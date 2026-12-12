import { useEffect, useState } from "react";
import { recordingBlob, deleteRecording } from "../workout/repository";
import type { Recording } from "../workout/types";
import { useWorkout } from "../workout/context";

export function RecordingPlayer({ recording }: { recording: Recording }) {
  const { act } = useWorkout();
  const [url, setUrl] = useState(""),
    [error, setError] = useState("");
  useEffect(() => {
    let disposed = false,
      objectUrl = "";
    void recordingBlob(recording.id)
      .then((blob) => {
        if (disposed) return;
        objectUrl = URL.createObjectURL(blob);
        setUrl(objectUrl);
      })
      .catch((e) => setError(String(e)));
    return () => {
      disposed = true;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [recording.id, recording.bytes]);
  const ext = recording.mimeType.includes("mp4") ? "mp4" : "webm";
  return (
    <div className="recording-player">
      {url && (
        <video
          src={url}
          controls
          playsInline
          preload="metadata"
          onError={() =>
            setError(
              "This interrupted clip may not be playable. Its saved chunks can still be downloaded.",
            )
          }
          aria-label="Saved set video"
        />
      )}
      <p className="muted">
        {recording.status} · {(recording.bytes / 1048576).toFixed(1)} MB ·{" "}
        {Math.round(recording.durationSeconds)} s
      </p>
      {(recording.error || error) && (
        <p className="form-error">{error || recording.error}</p>
      )}
      <div className="action-row">
        <a
          className="button small"
          href={url}
          download={`barpath-${recording.id}.${ext}`}
        >
          Download video ↗
        </a>
        <button
          className="text-button danger-text"
          onClick={() => void act(() => deleteRecording(recording.id))}
        >
          Delete video only
        </button>
      </div>
    </div>
  );
}
