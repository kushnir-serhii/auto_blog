import { Badge } from "@/components/ui/badge";
import { languageCode, languageName } from "@/features/brands/format";
import type { BrandLanguage } from "@/features/brands/schemas";

type BrandLanguagesProps = {
  languages: BrandLanguage[];
};

export const BrandLanguages = ({ languages }: BrandLanguagesProps) => (
  <ul aria-label="Languages" className="flex shrink-0 gap-1">
    {languages.map((language) => (
      <li key={language}>
        <Badge variant="outline">
          <span aria-hidden>{languageCode(language)}</span>
          <span className="sr-only">{languageName(language)}</span>
        </Badge>
      </li>
    ))}
  </ul>
);
