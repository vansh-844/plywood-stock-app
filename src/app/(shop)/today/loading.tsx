import { ButtonBones, TitleBones } from "@/ui/skeleton";
import { OwnerTabs } from "../heads";
import { DayBones } from "./day-bones";

export default function Loading() {
  return <><TitleBones title="Today"><ButtonBones /></TitleBones><OwnerTabs at="today" /><DayBones /></>;
}
