import { useState } from "react";
import { LogIn } from "lucide-react";
import type { SessionUser } from "../../shared/types";
import { clubApiUrl, useClub } from "../lib/club";
import { Field } from "./UiPrimitives";

export default function LoginForm({
  onSuccess,
}: {
  onSuccess: (user: SessionUser) => Promise<void>;
}) {
  const club = useClub();
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  return (
    <form
      onSubmit={async (e) => {
        e.preventDefault();
        if (loading) return;
        setLoading(true);
        setError("");
        const d = new FormData(e.currentTarget);
        try {
          const response = await fetch(clubApiUrl(club.slug, "/login"), {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              username: d.get("username"),
              password: d.get("password"),
            }),
          });
          const data = await response.json();
          if (!response.ok) {
            setError(data.error ?? "Giriş yapılamadı.");
            setLoading(false);
            return;
          }
          await onSuccess(data.user);
        } catch {
          setError("Sunucuya ulaşılamıyor.");
          setLoading(false);
        }
      }}
    >
      <p className="form-intro">
        {club.name} turnuva ve oyuncu kayıtlarını yönetmek için kulüp yöneticisi
        hesabınızla giriş yapın.
      </p>
      <Field label="Kullanıcı adı">
        <input name="username" required autoComplete="username" />
      </Field>
      <Field label="Şifre">
        <input
          name="password"
          type="password"
          required
          autoComplete="current-password"
        />
      </Field>
      {error && <p className="form-error">{error}</p>}
      <button className="button full" type="submit" disabled={loading}>
        <LogIn size={16} />
        {loading ? "Giriş yapılıyor…" : "Giriş yap"}
      </button>
    </form>
  );
}
