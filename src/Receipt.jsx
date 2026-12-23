import { useEffect, useState } from "react";
import { api } from "./supabase";

export default function Receipt({ id, ext, download }) {
  const [url, setUrl] = useState("");
  const [error, fail] = useState(false);
  useEffect(() => {
    let active = true,
      link;
    async function load() {
      try {
        const blob = await api("receipt", { id });
        if (!active) return;
        link = URL.createObjectURL(
          blob.slice(0, blob.size, ext === "png" ? "image/png" : "image/jpeg"),
        );
        setUrl(link);
      } catch {
        if (active) fail(true);
      }
    }
    load();
    return () => {
      active = false;
      if (link) URL.revokeObjectURL(link);
    };
  }, [id, ext]);
  return (
    <div className="proof">
      {error ? (
        <p role="alert">
          Preview unavailable. Download the receipt to review it.
        </p>
      ) : url ? (
        <img src={url} alt="Payment receipt" onError={() => fail(true)} />
      ) : (
        <p>Loading receipt…</p>
      )}
      <button onClick={download}>Download receipt</button>
    </div>
  );
}
