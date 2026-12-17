export const metadata = { title: "Tsanim Playground — Javiz" };

/** The tsanim engine's own playground (a built copy lives in public/tsanim/, see npm run sync:tsanim). */
export default function TsanimPlaygroundPage() {
    return (
        <div className="flex flex-col" style={{ height: "calc(100vh - 57px)" }}>
            <iframe src="/tsanim/playground.html" title="tsanim playground" className="w-full flex-1 border-0" allow="autoplay" />
        </div>
    );
}
