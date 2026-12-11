// Japanese speech with the browser's own voice. Call it only from a click or key press.

export const canSpeak = () => typeof window !== "undefined" && "speechSynthesis" in window;

export function speakJa(text: string) {
    if (!canSpeak()) return;
    try {
        window.speechSynthesis.cancel();
        const u = new SpeechSynthesisUtterance(text);
        u.lang = "ja-JP";
        u.rate = 0.8;
        u.volume = 0.8;
        window.speechSynthesis.speak(u);
    } catch {
        /* no voice available: stay silent */
    }
}
