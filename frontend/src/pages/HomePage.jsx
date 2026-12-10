
import CustomerNavbar from "../components/customer/CustomerNavbar";
import HomeHero from "../components/customer/HomeHero";
import CategorySection from "../components/customer/CategorySection";
import FeaturedProducts from "../components/customer/FeaturedProducts";
import NewArrivals from "../components/customer/NewArrivals";
import WhyShopSection from "../components/customer/WhyShopSection";
import CustomerFooter from "../components/customer/CustomerFooter";

function HomePage() {
  return (
    <div className="min-h-screen bg-[#FFFAF3]">
      <CustomerNavbar />

      <main>
        <HomeHero />
        <CategorySection />
        <FeaturedProducts />
        <NewArrivals />
        <WhyShopSection />
      </main>

      <CustomerFooter />
    </div>
  );
}

export default HomePage;

