import TypingShark from "../components/TypingShark";

export const metadata = { title: "Typing Shark" };

export default function TypingSharkPage() {
    return (
        <div className="flex flex-col" style={{ height: "calc(100vh - 57px)" }}>
            <TypingShark />
        </div>
    );
}
