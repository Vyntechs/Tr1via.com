// Design-preview sample data for the /dev/host gallery pages ONLY.
//
// These values used to be built into the components as defaults, so the
// real setup screens showed them to the real host. The components now show
// nothing when a caller passes nothing; the dev galleries pass these
// explicitly so the design previews still look filled in.

import type { HostGenImageUploadProps, RecentTopic } from "@/components/host/gen";
import type { IdeaCard } from "@/lib/host/pickTopicIdeas";
import type { TopicHistoryEntry } from "@/lib/host/topicHistory";

export const DEMO_RECENT_TOPICS: RecentTopic[] = [
  { name: "Pixar Movies", date: "Apr 2", used: true },
  { name: "Geography", date: "last night" },
  { name: "NFL Teams", date: "May 12" },
  { name: "90s Music", date: "May 7" },
  { name: "Local Madison", date: "May 5" },
  { name: "Greek Mythology", date: "Apr 23" },
  { name: "World Cup", date: "Apr 16" },
  { name: "Cocktails", date: "Apr 9" },
  { name: "Beatles", date: "Mar 26" },
];

export const DEMO_TOPIC_HISTORY: TopicHistoryEntry[] = [
  {
    name: "Pixar Movies",
    topic: "Pixar Movies",
    keys: ["pixar movie"],
    runs: [
      { date: "Apr 2", playedAt: "2026-04-02T23:00:00Z", percentRight: 64 },
      { date: "Jan 15", playedAt: "2026-01-15T23:00:00Z", percentRight: 58 },
    ],
  },
];

export const DEMO_TOPIC_IDEAS: IdeaCard[] = [
  { key: "demo-season", name: "Fireworks", topic: "Fireworks, include the Fourth of July, sparklers and how they work", hook: "Everyone has a story about a loud night.", lane: "calendar", tag: { kind: "season", label: "In season" }, bringBack: false },
  { key: "demo-back", name: "Pixar Movies", topic: "Pixar Movies", hook: "Your room got 64% right when you ran it on Apr 2.", lane: "back", tag: { kind: "back", label: "Bring back \u00b7 last run Apr 2" }, bringBack: true },
  { key: "demo-double", name: "Mavericks", topic: "Mavericks, include the Dallas Mavericks, cattle and Mav Mix", hook: "One word, three different answers.", lane: "double", tag: { kind: "lane", label: "Double meaning" }, bringBack: false },
  { key: "demo-texas", name: "Texas Barbecue", topic: "Texas Barbecue, include brisket, pits and famous joints", hook: "Everyone has a strong opinion.", lane: "texas", tag: { kind: "lane", label: "Texas" }, bringBack: false },
  { key: "demo-pop", name: "Boy Bands", topic: "Boy Bands, include NSYNC, Backstreet Boys and their biggest hits", hook: "Half the room knows every word.", lane: "popculture", tag: { kind: "lane", label: "Pop culture" }, bringBack: false },
  { key: "demo-everyday", name: "Breakfast Foods", topic: "Breakfast Foods, include cereal, pancakes and diner classics", hook: "Easy to start, hard to finish.", lane: "everyday", tag: { kind: "lane", label: "Everyday" }, bringBack: false },
  { key: "demo-extra", name: "Road Trips", topic: "Road Trips, include highways, roadside stops and landmarks", hook: "Shows how well you know the map.", lane: "everyday", tag: { kind: "lane", label: "Everyday" }, bringBack: false },
];

export const DEMO_RECENT_PHOTOS: NonNullable<HostGenImageUploadProps["recent"]> = [
  { id: "u1", seed: "linda1", name: "Paris · Eiffel night", used: 3, date: "Apr 9" },
  { id: "u2", seed: "linda2", name: "Café Hugo · table", used: 1, date: "Apr 9" },
  { id: "u3", seed: "linda3", name: "Soul Fire · sign", used: 12, date: "Feb 15" },
];

export const DEMO_UPLOAD_FILENAME = "paris-eiffel-2024.jpg";
export const DEMO_UPLOAD_PERCENT = 68;
export const DEMO_EDIT_EYEBROW = "EDIT QUESTION · 6 OF 20";
