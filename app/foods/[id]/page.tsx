import { FoodDetail } from "@/components/food-detail";
export default async function FoodPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return (
    <main className="standalone-food-page">
      <FoodDetail id={id} page />
    </main>
  );
}
