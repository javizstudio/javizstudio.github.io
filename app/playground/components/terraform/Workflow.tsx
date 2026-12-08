"use client";

/** How the pieces fit: your files, Terraform, the state and the cloud. */
export function Workflow() {
    return (
        <svg viewBox="0 0 640 250" className="w-full" role="img" aria-label="Your .tf files go into Terraform. Terraform plans and applies changes to the cloud and keeps notes in the state.">
            <defs>
                <marker id="tf-arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="12" markerHeight="12" markerUnits="userSpaceOnUse" orient="auto-start-reverse">
                    <path d="M 0 0 L 10 5 L 0 10 z" fill="#475569" />
                </marker>
            </defs>
            <rect x="15" y="25" width="160" height="80" rx="14" fill="#e0f2fe" stroke="#0284c7" strokeWidth="3" />
            <text x="95" y="58" textAnchor="middle" fontSize="17" fontWeight="700" fill="#0c4a6e">
                Your .tf files
            </text>
            <text x="95" y="82" textAnchor="middle" fontSize="13" fill="#0c4a6e">
                what you want
            </text>

            <rect x="240" y="25" width="160" height="80" rx="14" fill="#ede9fe" stroke="#7c3aed" strokeWidth="3" />
            <text x="320" y="58" textAnchor="middle" fontSize="17" fontWeight="700" fill="#4c1d95">
                Terraform
            </text>
            <text x="320" y="82" textAnchor="middle" fontSize="13" fill="#4c1d95">
                plan and apply
            </text>

            <rect x="465" y="25" width="160" height="80" rx="14" fill="#dcfce7" stroke="#16a34a" strokeWidth="3" />
            <text x="545" y="58" textAnchor="middle" fontSize="17" fontWeight="700" fill="#14532d">
                The cloud
            </text>
            <text x="545" y="82" textAnchor="middle" fontSize="13" fill="#14532d">
                what really exists
            </text>

            <rect x="240" y="160" width="160" height="62" rx="14" fill="#fef3c7" stroke="#d97706" strokeWidth="3" />
            <text x="320" y="188" textAnchor="middle" fontSize="17" fontWeight="700" fill="#78350f">
                The state
            </text>
            <text x="320" y="209" textAnchor="middle" fontSize="13" fill="#78350f">
                what Terraform made
            </text>

            <line x1="175" y1="65" x2="238" y2="65" stroke="#475569" strokeWidth="3" markerEnd="url(#tf-arrow)" />
            <text x="206" y="55" textAnchor="middle" fontSize="12" fill="#334155">
                reads
            </text>
            <line x1="400" y1="55" x2="463" y2="55" stroke="#475569" strokeWidth="3" markerEnd="url(#tf-arrow)" />
            <text x="432" y="45" textAnchor="middle" fontSize="12" fill="#334155">
                apply
            </text>
            <line x1="463" y1="82" x2="402" y2="82" stroke="#475569" strokeWidth="3" strokeDasharray="6 4" markerEnd="url(#tf-arrow)" />
            <text x="432" y="100" textAnchor="middle" fontSize="12" fill="#334155">
                refresh
            </text>
            <line x1="320" y1="107" x2="320" y2="158" stroke="#475569" strokeWidth="3" markerStart="url(#tf-arrow)" markerEnd="url(#tf-arrow)" />
            <text x="334" y="136" fontSize="12" fill="#334155">
                read and save
            </text>
            <text x="15" y="150" fontSize="14" fontWeight="700" fill="#334155">
                init
            </text>
            <text x="15" y="172" fontSize="14" fontWeight="700" fill="#334155">
                fmt, validate
            </text>
            <text x="15" y="194" fontSize="14" fontWeight="700" fill="#334155">
                plan: preview
            </text>
            <text x="15" y="216" fontSize="14" fontWeight="700" fill="#334155">
                apply: do it
            </text>
            <text x="15" y="238" fontSize="14" fontWeight="700" fill="#334155">
                destroy: remove
            </text>
        </svg>
    );
}
