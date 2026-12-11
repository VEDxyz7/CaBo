import type { Metadata } from "next";
import { PracticeClient } from "@/components/game/practice-client";
export const metadata: Metadata = { title: "Play against bots · CABO", description: "Play a complete free-to-play local CABO match against one, two or three bots. No wallet required." };
export default function PlayPage() { return <PracticeClient/>; }
