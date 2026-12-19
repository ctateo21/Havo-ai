import { BookOpen } from "lucide-react";
import { Button } from "@/components/ui/button";

/** Havo Education section for Florida homeowners insurance cost. */
export const HAVO_INSURANCE_GUIDE_PATH = "/education#florida-homeowners-insurance-cost";
export const HAVO_INSURANCE_GUIDE_LABEL = "Florida Homeowners Insurance Guide";

export function InsuranceGuideLink() {
  return (
    <div className="flex justify-center px-2">
      <Button
        asChild
        variant="outline"
        className="h-auto max-w-full whitespace-normal border-primary px-3 py-2 text-center text-primary hover:bg-primary hover:text-white"
      >
        <a href={HAVO_INSURANCE_GUIDE_PATH} data-testid="insurance-guide-link">
          <BookOpen className="h-4 w-4 shrink-0" />
          {HAVO_INSURANCE_GUIDE_LABEL}
        </a>
      </Button>
    </div>
  );
}
