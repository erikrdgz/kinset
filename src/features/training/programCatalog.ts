import type { Profile } from "../../domain/legacy";

export const NIPPARD_MINIMALIST = {
  title: "The Best Science-Based Minimalist Workout Plan",
  author: "Jeff Nippard",
  url: "https://jeffnippard.com/blogs/news/the-best-science-based-minimalist-workout-plan-under-45-mins",
};

type PublishedProgram = {
  id: string;
  name: string;
  author: string;
  url: string;
  access: "Free" | "Paid";
  days: number[];
  equipment: Profile["equipment"][];
  experience: Profile["experience"][];
  goals: Profile["goal"][];
  emphasis: "minimal" | "strength" | "muscle";
  requirement?: string;
};

const allExperience: Profile["experience"][] = ["New to lifting", "Getting back into it", "Training regularly", "Training for years"];
const startingExperience: Profile["experience"][] = ["New to lifting", "Getting back into it"];
const muscleGoals: Profile["goal"][] = ["Build muscle", "Body recomposition", "Support getting leaner"];
const allGoals: Profile["goal"][] = [...muscleGoals, "Build strength", "Build consistency"];

/** Verified on the publishers' own pages on 2026-11-30. These are links to
 * complete published programs, not claims that their paid contents ship in Kinset.
 * Keep eligibility conservative: no gym program is a no-equipment recommendation.
 */
export const publishedPrograms: PublishedProgram[] = [
  {
    id: "nippard-fundamentals", name: "Fundamentals Hypertrophy", author: "Jeff Nippard",
    url: "https://jeffnippard.com/products/fundamentals-hypertrophy-program", access: "Paid",
    days: [3, 4, 5], equipment: ["Full gym"], experience: startingExperience,
    goals: allGoals, emphasis: "muscle",
  },
  {
    id: "nippard-essentials", name: "The Essentials", author: "Jeff Nippard",
    url: "https://jeffnippard.com/products/the-essentials-program", access: "Paid",
    days: [2, 3, 4, 5], equipment: ["Full gym"], experience: allExperience,
    goals: allGoals, emphasis: "minimal",
  },
  {
    id: "bbm-express", name: "Beginner Express", author: "Barbell Medicine",
    url: "https://www.barbellmedicine.com/blog/the-beginner-prescription-blog/", access: "Free",
    days: [2], equipment: ["Full gym"], experience: startingExperience,
    goals: allGoals, emphasis: "strength",
  },
  {
    id: "bbm-foundational", name: "Beginner Foundational", author: "Barbell Medicine",
    url: "https://www.barbellmedicine.com/the-beginner-prescription/", access: "Free",
    days: [3], equipment: ["Full gym"], experience: startingExperience,
    goals: allGoals, emphasis: "strength",
  },
  {
    id: "ms-dumbbell-full", name: "3-Day Dumbbell Full Body", author: "Josh England · Muscle & Strength",
    url: "https://www.muscleandstrength.com/workouts/3-day-full-body-dumbbell-workout", access: "Free",
    days: [3], equipment: ["Dumbbells", "Full gym"], experience: startingExperience,
    goals: [...muscleGoals, "Build consistency"], emphasis: "muscle",
    requirement: "A bench and stable step are used in the published routine.",
  },
  {
    id: "ms-dumbbell-upper-lower", name: "4-Day Dumbbell Upper / Lower", author: "Josh England · Muscle & Strength",
    url: "https://www.muscleandstrength.com/workouts/dumbbell-only-upper-lower-workout-routine", access: "Free",
    days: [4], equipment: ["Dumbbells", "Full gym"], experience: allExperience,
    goals: muscleGoals, emphasis: "muscle",
    requirement: "An adjustable bench is used in the published routine.",
  },
  {
    id: "ms-gym-upper-lower", name: "4-Day Gym Upper / Lower", author: "Steve Shaw · Muscle & Strength",
    url: "https://www.muscleandstrength.com/workouts/upper-lower-4-day-gym-bodybuilding-workout", access: "Free",
    days: [4], equipment: ["Full gym"], experience: allExperience,
    goals: muscleGoals, emphasis: "muscle",
  },
];

export type PublishedProgramMatch = PublishedProgram & { matchedDays: number; reason: string };

/** Days are an availability ceiling, not permission to invent a 6/7-day version.
 * Equipment and experience are gates. Rank whole programs, with exact schedule
 * matches first; ties preserve the reviewed catalog order.
 */
export function matchPublishedPrograms(profile: Profile): PublishedProgramMatch[] {
  const emphasis = profile.goal === "Build consistency" ? "minimal" : profile.goal === "Build strength" ? "strength" : "muscle";
  return publishedPrograms
    .filter(p => p.equipment.includes(profile.equipment) && p.experience.includes(profile.experience) && p.goals.includes(profile.goal) && p.days.some(d => d <= profile.days))
    .map(p => {
      const matchedDays = Math.max(...p.days.filter(d => d <= profile.days));
      const score = (matchedDays === profile.days ? 100 : matchedDays * 5) + (p.emphasis === emphasis ? 20 : 0) + (p.equipment.length === 1 ? 2 : 0);
      const reason = `${matchedDays} days a week · ${p.emphasis === "minimal" ? "Shorter sessions" : p.emphasis === "strength" ? "Strength foundation" : "Muscle building"}`;
      return { ...p, matchedDays, reason, score };
    })
    .sort((a, b) => b.score - a.score)
    .map(({ score: _score, ...p }) => p);
}

/** Guidance the Kinset-authored routines cite. Lives here so the plan builder and the
 * recommender can both reference it without importing each other. */
export const TRAINING_SOURCE = "https://acsm.org/resistance-training-guidelines-update-2026/";
