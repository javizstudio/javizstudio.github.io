import Image from "next/image";

/** The Javiz logo (public/jlogo.png), cropped to its circle so the square backdrop doesn't show. */
export function Logo({ className = "size-7" }: { className?: string }) {
    return (
        <span className={`relative inline-block shrink-0 overflow-hidden rounded-full ${className}`}>
            <Image src="/jlogo.png" alt="" width={1080} height={1080} priority className="size-full scale-[1.12]" />
        </span>
    );
}
