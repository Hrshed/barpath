import {
  appendVideo,
  createRecording,
  finalizeVideo,
} from "../workout/repository";
import type { Recording } from "../workout/types";

/** Records the existing stream. Encoding never redraws or duplicates the camera. */
export class SetRecorder {
  private recorder: MediaRecorder | null = null;
  private queue = Promise.resolve();
  private stopped: Promise<Recording | null>;
  private resolve!: (value: Recording | null) => void;
  private started = 0;
  private sequence = 0;
  private failure = "";
  private interruption = "";
  private stopping = false;
  private finished = false;
  readonly id = crypto.randomUUID();
  constructor(
    private context: { workoutId: string; setId: string; captureId: string },
  ) {
    this.stopped = new Promise((resolve) => {
      this.resolve = resolve;
    });
  }
  static supported() {
    return typeof MediaRecorder !== "undefined";
  }
  async start(stream: MediaStream) {
    if (!SetRecorder.supported())
      throw new Error(
        "Video recording is unavailable in this browser. Your workout can still be logged.",
      );
    const type = ["video/mp4", "video/webm;codecs=vp8", "video/webm"].find(
      (t) => MediaRecorder.isTypeSupported(t),
    );
    const recorder = new MediaRecorder(
      new MediaStream(stream.getVideoTracks()),
      { ...(type ? { mimeType: type } : {}), videoBitsPerSecond: 1_500_000 },
    );
    this.recorder = recorder;
    try {
      await createRecording({
        id: this.id,
        ...this.context,
        createdAt: new Date().toISOString(),
        mimeType: recorder.mimeType,
        status: "recording",
        bytes: 0,
        chunks: 0,
        durationSeconds: 0,
      });
    } catch (error) {
      this.recorder = null;
      this.resolve(null);
      throw error;
    }
    recorder.addEventListener("dataavailable", (e) => {
      if (e.data.size) {
        const sequence = this.sequence++;
        this.queue = this.queue
          .then(() => appendVideo(this.id, sequence, e.data))
          .catch((error) => {
            this.failure = String(error);
          });
      }
    });
    recorder.addEventListener("error", (e) => {
      this.failure = (e as ErrorEvent).message || "Video encoder failed.";
    });
    recorder.addEventListener(
      "stop",
      () => {
        void this.finish();
      },
      { once: true },
    );
    this.started = performance.now();
    try {
      recorder.start(1000);
    } catch (error) {
      this.failure = String(error);
      await this.finish();
      throw error;
    }
  }
  private async finish() {
    if (this.finished) return;
    this.finished = true;
    await this.queue;
    try {
      const record = await finalizeVideo(this.id, {
        status: this.failure
          ? "failed"
          : this.interruption
            ? "interrupted"
            : "ready",
        durationSeconds: Math.max(0, (performance.now() - this.started) / 1000),
        ...(this.failure || this.interruption
          ? { error: this.failure || this.interruption }
          : {}),
      });
      this.resolve(record);
    } catch {
      this.resolve(null);
    }
  }
  stop(interrupted = "") {
    this.interruption ||= interrupted;
    if (!this.stopping) {
      this.stopping = true;
      if (!this.recorder) this.resolve(null);
      else if (this.recorder.state !== "inactive") {
        try {
          this.recorder.stop();
        } catch {
          void this.finish();
        }
      }
      // An inactive encoder may still have its final dataavailable/stop events queued.
      // The stop listener finalizes only after those chunks enter the write queue.
    }
    return this.stopped;
  }
}
