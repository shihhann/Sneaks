import { useEffect, useState } from "react";
import { ArrowUpRight, Footprints } from "lucide-react";
import { Link } from "react-router";
import { getPublicCategories } from "../../services/categoryService";

const fallbackImage = "/images/categories/casual.jpg";

function CategorySection() {
  const [categories, setCategories] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    const fetchCategories = async () => {
      try {
        setLoading(true);
        setError("");

        const data = await getPublicCategories();

        setCategories(Array.isArray(data) ? data : []);
      } catch (err) {
        console.error("Failed to fetch categories:", err);
        setError("Unable to load categories. Please try again.");
      } finally {
        setLoading(false);
      }
    };

    fetchCategories();
  }, []);

  return (
    <section className="bg-[#FFFAF3] px-5 py-14 sm:px-8 lg:px-12 lg:py-16">
      <div className="mx-auto max-w-[1440px]">
        {/* Section Heading */}
        <div className="mb-8 flex items-end justify-between gap-4">
          <div>
            <p className="mb-2 text-xs font-bold uppercase tracking-[0.18em] text-[#F62440]">
              Find Your Perfect Pair
            </p>

            <h2 className="font-heading text-3xl font-extrabold tracking-tight text-[#171717] sm:text-4xl">
              Shop by Category
            </h2>

            <p className="mt-2 text-sm text-[#686868]">
              Explore sneakers made for every style and every occasion.
            </p>
          </div>

          <Link
            to="/shop"
            className="hidden items-center gap-1.5 text-sm font-semibold text-[#171717] transition hover:text-[#F62440] sm:inline-flex"
          >
            View All
            <ArrowUpRight size={17} />
          </Link>
        </div>

        {/* Loading State */}
        {loading && (
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {[1, 2, 3, 4].map((item) => (
              <div
                key={item}
                className="h-[300px] animate-pulse rounded-2xl bg-[#EAE4DC] sm:h-[320px] lg:h-[350px]"
              />
            ))}
          </div>
        )}

        {/* Error State */}
        {!loading && error && (
          <div className="rounded-xl bg-white px-5 py-10 text-center">
            <p className="text-sm font-medium text-red-500">{error}</p>
          </div>
        )}

        {/* Empty State */}
        {!loading && !error && categories.length === 0 && (
          <div className="rounded-xl bg-white px-5 py-10 text-center">
            <p className="text-sm text-[#686868]">
              No categories available at the moment.
            </p>
          </div>
        )}

        {/* Dynamic Category Cards */}
        {!loading && !error && categories.length > 0 && (
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {categories.map((category) => (
              <Link
                key={category.id}
                to={`/shop?category=${category.id}`}
                className="group relative h-[300px] overflow-hidden rounded-2xl bg-[#EAE4DC] sm:h-[320px] lg:h-[350px]"
              >
                {/* Fallback Background */}
                <div className="absolute inset-0 flex items-center justify-center bg-[#EAE4DC]">
                  <Footprints size={48} className="text-[#686868]/40" />
                </div>

                {/* Category Image */}
                {category.image && (
                  <img
                    src={category.image}
                    alt={`${category.name} sneakers`}
                    loading="lazy"
                    onError={(e) => {
                      e.currentTarget.style.display = "none";
                    }}
                    className="absolute inset-0 h-full w-full object-cover transition-transform duration-700 group-hover:scale-105"
                  />
                )}

                {/* Image Overlay */}
                <div className="absolute inset-0 bg-gradient-to-t from-black/65 via-black/5 to-transparent" />

                {/* Card Content */}
                <div className="absolute inset-x-0 bottom-0 flex items-end justify-between p-5">
                  <div>
                    <h3 className="font-heading text-2xl font-bold text-white">
                      {category.name}
                    </h3>

                    <p className="mt-1 text-xs font-medium text-white/85">
                      {category.description}
                    </p>
                  </div>

                  <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-white text-[#171717] transition-all duration-300 group-hover:bg-[#F62440] group-hover:text-white">
                    <ArrowUpRight size={19} />
                  </span>
                </div>
              </Link>
            ))}
          </div>
        )}
      </div>
    </section>
  );
}

export default CategorySection;
