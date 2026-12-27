import { useEffect, useRef, useState } from "react";
import { api } from "../services/api";

export default function Auth({ reason, onLogin, onClose }) {
    const [signup, setSignup] = useState(false);
    const [name, setName] = useState("");
    const [email, setEmail] = useState("");
    const [password, setPassword] = useState("");
    const [error, setError] = useState("");
    const [loading, setLoading] = useState(false);
    const dialog = useRef(null);

    useEffect(() => {
        const el = dialog.current;
        if (!el.open) el.showModal();
        return () => el.close();
    }, []);

    async function submit(event) {
        event.preventDefault();
        setLoading(true);
        setError("");

        try {
            onLogin(await api(`/auth/${signup ? "signup" : "login"}`, {
                method: "POST",
                body: signup ? { name, email, password } : { email, password }
            }));
        } catch (err) {
            setError(err.message);
            setLoading(false);
        }
    }

    return (
        <dialog ref={dialog} className="auth" aria-labelledby="auth-title"
            onCancel={event => { event.preventDefault(); onClose(); }}
            onClick={event => event.target === dialog.current && onClose()}>
            <div className="auth-body">
                <button type="button" className="close" aria-label="Close" onClick={onClose}>
                    <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true">
                        <path d="M6 6l12 12M18 6L6 18" />
                    </svg>
                </button>

                <h2 id="auth-title">{signup ? "Create your account" : "Sign in"}</h2>
                {reason && <p className="hint">{reason}.</p>}

                <form onSubmit={submit}>
                    {signup && (
                        <label>
                            Name
                            <input value={name} autoComplete="name" maxLength={40} required
                                onChange={event => setName(event.target.value)} />
                            <small>Other fans see this in chat.</small>
                        </label>
                    )}
                    <label>
                        Email
                        <input type="email" value={email} autoComplete="email" required
                            onChange={event => setEmail(event.target.value)} />
                    </label>
                    <label>
                        Password
                        <input type="password" value={password} required
                            autoComplete={signup ? "new-password" : "current-password"}
                            minLength={signup ? 8 : undefined}
                            onChange={event => setPassword(event.target.value)} />
                        {signup && <small>At least 8 characters.</small>}
                    </label>

                    {error && <p className="error" role="alert">{error}</p>}

                    <button type="submit" disabled={loading}>
                        {loading ? "One moment" : signup ? "Create account" : "Sign in"}
                    </button>
                </form>

                <p className="auth-switch">
                    {signup ? "Already have an account?" : "New here?"}{" "}
                    <button type="button" className="link" onClick={() => {
                        setSignup(!signup);
                        setError("");
                    }}>
                        {signup ? "Sign in" : "Create an account"}
                    </button>
                </p>
            </div>
        </dialog>
    );
}
