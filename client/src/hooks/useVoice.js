import { useEffect, useRef, useState } from "react";

const Recognition = window.SpeechRecognition || window.webkitSpeechRecognition;

const PROBLEMS = {
    "not-allowed": "Allow microphone access to ask by voice.",
    "service-not-allowed": "Voice isn't available in this browser.",
    "no-speech": "Didn't catch that. Try again.",
    "audio-capture": "No microphone found.",
    network: "Voice needs an internet connection."
};

export default function useVoice({ onText, onDone }) {
    const [listening, setListening] = useState(false);
    const [problem, setProblem] = useState("");
    const active = useRef(null);

    useEffect(() => () => {
        active.current?.abort();
        window.speechSynthesis?.cancel();
    }, []);

    function listen() {
        if (listening) return active.current?.stop();

        window.speechSynthesis?.cancel();
        setProblem("");

        const recognition = new Recognition();
        recognition.lang = "en-IN";
        recognition.interimResults = true;

        let heard = "";
        let failed = false;
        recognition.onresult = event => {
            heard = [...event.results].map(r => r[0].transcript).join("");
            onText(heard);
        };
        recognition.onerror = event => {
            failed = true;
            if (event.error !== "aborted") {
                setProblem(PROBLEMS[event.error] || "Voice didn't work. Try typing.");
            }
        };
        recognition.onend = () => {
            setListening(false);
            if (!failed && heard.trim()) onDone(heard);
        };

        active.current = recognition;
        recognition.start();
        setListening(true);
    }

    function speak(text) {
        if (!window.speechSynthesis) return;
        window.speechSynthesis.cancel();
        const speech = new SpeechSynthesisUtterance(
            text.replace(/(\d+)\/(\d+)/g, "$1 for $2"));
        speech.lang = "en-IN";
        window.speechSynthesis.speak(speech);
    }

    return {
        canListen: Boolean(Recognition),
        canSpeak: "speechSynthesis" in window,
        listening, problem, listen, speak
    };
}
