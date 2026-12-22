import Link from "next/link";
import { PlusIcon } from "lucide-react";
import { Button } from "@/components/ui/button";

type AddBrandButtonProps = {
  variant?: "default" | "outline";
};

export const AddBrandButton = ({ variant = "default" }: AddBrandButtonProps) => (
  <Button asChild variant={variant}>
    <Link href="/brands/new">
      <PlusIcon aria-hidden />
      Add brand
    </Link>
  </Button>
);
