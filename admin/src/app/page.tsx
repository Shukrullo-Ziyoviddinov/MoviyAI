import { AddActorPanel } from "@/components/home/AddActorPanel";
import { AddBannerPanel } from "@/components/home/AddBannerPanel";
import { AddMoviePanel } from "@/components/home/AddMoviePanel";
import { AddShortPanel } from "@/components/shorts/AddShortPanel";
import { DailyContent } from "@/components/home/DailyContent";
import {AIUsageSummary} from '@/components/ai-usage/AIUsageSummary';

export default function HomePage() {
  return (
    <section className="p-6">
      <div className="rounded-[20px] border border-[rgba(40,70,130,0.35)] bg-[#070A12] p-5">
        <h2 className="text-lg font-semibold text-[#F3F4F6]">Amallar</h2>
        <div className="mt-4 flex flex-wrap items-center gap-3">
          <AddMoviePanel />
          <AddActorPanel />
          <AddBannerPanel />
          <AddShortPanel />
          <AIUsageSummary />
        </div>
      </div>
      <DailyContent />
    </section>
  );
}
