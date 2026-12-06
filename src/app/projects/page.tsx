import type { Metadata } from "next";
import StandalonePage from "@/concept/standalone";
import { personalInfo } from "@/data/portfolio";

export const metadata: Metadata = {
  title: `Projects | ${personalInfo.name}`,
  description: `Selected projects by ${personalInfo.name}.`,
  alternates: { canonical: "/projects" },
};

const projects = [
  { id: "p-signage", title: "Real-Time Digital Signage System", role: "Lead Developer", blurb: "Offline-first Electron players, real-time telemetry and a React CMS secured with mTLS device APIs." },
  { id: "p-exam", title: "University Online Exam Software", role: "Full-Stack", blurb: "Admin and student portals serving 5,000+ users, with caching and performance tuning." },
  { id: "p-vidchat", title: "VidChat", role: "Solo", blurb: "Peer-to-peer video calls with WebRTC, screen sharing and chat." },
  { id: "p-magic", title: "Magic Notes", role: "Maintainer", blurb: "Open-source student notes app with 18+ contributors." },
  { id: "p-encrypt", title: "@anuragkmr_45/encrypt-decrypt", role: "npm", blurb: "AES-256-GCM encryption utility with secure defaults, on npm." },
];

export default function ProjectsPage() {
  const items = projects.map((p, i) => ({ num: String(i + 1).padStart(2, "0"), title: p.title, org: p.role, blurb: p.blurb, href: `/?pg=${p.id}` }));
  return <StandalonePage label="Projects" title="Things I've" em="built." intro="Selected work. Open one for the full write-up." items={items} />;
}
