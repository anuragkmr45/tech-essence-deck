import type { Metadata } from "next";
import StandalonePage from "@/concept/standalone";
import { experience, personalInfo } from "@/data/portfolio";

export const metadata: Metadata = {
  title: `Experience | ${personalInfo.name}`,
  description: `Career timeline of ${personalInfo.name}.`,
  alternates: { canonical: "/experience" },
};

export default function ExperiencePage() {
  const items = experience.map((e) => ({
    period: e.period,
    title: e.title,
    org: `${e.company} · ${e.location}`,
    blurb: e.description,
    bullets: e.bullets,
    tags: e.technologies,
  }));
  return <StandalonePage label="Experience" title="Where I've" em="worked." intro="My career so far, newest first." items={items} timeline />;
}
