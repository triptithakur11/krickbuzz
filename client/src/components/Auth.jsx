import { useState } from "react";
import { api } from "../services/api";

export default function Auth({ onLogin }) {
    const [signup, setSignup] = useState(false);
    const [name, setName] = useState("");
    const [email, setEmail] = useState("");
    const [password, setPassword] = useState("");
    const [error, setError] = useState("");
    const [loading, setLoading] = useState(false);

    async function submit(e) {
        e.preventDefault();
        setLoading(true);
        setError("");

        try {
            const data = await api(
                `/auth/${signup ? "signup" : "login"}`,
                {
                    method: "POST",
                    body: JSON.stringify(
                        signup
                            ? { name, email, password }
                            : { email, password }
                    )
                }
            );

            onLogin(data);
        } catch (err) {
            setError(err.message);
        } finally {
            setLoading(false);
        }
    }

    return (
        <section className="panel auth">
            <h2>{signup ? "Create account" : "Fan Login"}</h2>

            <form onSubmit={submit}>
                {signup && (
                    <input
                        aria-label="Name"
                        placeholder="Full name"
                        value={name}
                        onChange={e => setName(e.target.value)}
                        required
                    />
                )}

                <input
                    type="email"
                    aria-label="Email"
                    placeholder="Email"
                    value={email}
                    onChange={e => setEmail(e.target.value)}
                    required
                />

                <input
                    type="password"
                    aria-label="Password"
                    placeholder="Password"
                    value={password}
                    onChange={e => setPassword(e.target.value)}
                    required
                />

                <button disabled={loading}>
                    {loading ? "Please wait..." : signup ? "Signup" : "Login"}
                </button>
            </form>

            {error && <p className="error" role="alert">{error}</p>}

            <button
                className="secondary"
                onClick={() => {
                    setSignup(!signup);
                    setError("");
                }}
            >
                {signup ? "Already registered? Login" : "New fan? Signup"}
            </button>
        </section>
    );
}