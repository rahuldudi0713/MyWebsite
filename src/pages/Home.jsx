import { useApi, useTitle } from "../lib/hooks";
import { useStore } from "../context/StoreContext";
import { Hero, TrustStrip, CategoryRow, ProductRail, AdCarousel, GiftTeaser, Story, Reels, Marketplaces, BerryClubPromo } from "../components/home/HomeSections";
import { Newsletter } from "../components/layout/Footer";

export default function Home() {
  useTitle("");
  const { campaign } = useStore();
  const trending = useApi("/products?trending=1&limit=18");
  const best = useApi("/products?bestseller=1&sort=popular&limit=18");
  const fresh = useApi("/products?category=new-arrivals&limit=18");
  const gifts = useApi("/products?category=gift-combos&sort=popular&limit=10");
  const ids = campaign?.featuredProductIds?.join(",") || "";
  const featured = useApi(ids ? `/products?ids=${ids}&limit=24` : null);
  const special = useApi("/products?featured=1&sort=featured&limit=18");
  return (
    <>
      <Hero />
      <TrustStrip />
      {campaign && featured.data?.length > 0 && <ProductRail eyebrow={campaign.tagline || "Limited time"} title={`${campaign.name} picks`} products={featured.data} loading={featured.loading} to="/shop" bg="bg-blush" />}
      <CategoryRow />
      <ProductRail eyebrow="Everyone's wearing" title="Trending Now" products={trending.data || []} loading={trending.loading} to="/shop" bg="bg-white" />
      <AdCarousel />
      <ProductRail eyebrow="Just landed" title="New Arrivals" subtitle="Fresh from our studio — be the first to wear them." products={fresh.data || []} loading={fresh.loading} to="/category/new-arrivals" />
      <GiftTeaser products={gifts.data} />
      <ProductRail eyebrow="Most loved" title="Best Sellers" products={best.data || []} loading={best.loading} to="/shop?sort=popular" />
      <BerryClubPromo />
      {special.data?.some(p => p.highlight) && <ProductRail eyebrow="Handpicked" title="Special Collection" products={special.data.filter(p => p.highlight)} loading={special.loading} to="/shop" bg="bg-ivory" />}
      <Reels />
      <Marketplaces />
      <Story />
      <Newsletter />
    </>
  );
}
