
import { useEffect, useState } from "react";
import { Footprints, Star } from "lucide-react";
import { Link } from "react-router";

import {
  getPublicProductRecommendations,
} from "../../../services/productService";
import { getDiscountPercentage } from "../../../utils/pricing";

function ProductRecommendations({ productId }) {
  const [products, setProducts] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let isMounted = true;

    const fetchRecommendations = async () => {
      try {
        setLoading(true);

        const data =
          await getPublicProductRecommendations(productId);

        if (!isMounted) return;

        setProducts(Array.isArray(data) ? data.slice(0, 4) : []);
      } catch (err) {
        console.error("Failed to load product recommendations:", err);

        if (isMounted) {
          setProducts([]);
        }
      } finally {
        if (isMounted) {
          setLoading(false);
        }
      }
    };

    if (productId) {
      fetchRecommendations();
    }

    return () => {
      isMounted = false;
    };
  }, [productId]);

  // Hide section while loading or when no recommendations exist.
  if (loading || products.length === 0) {
    return null;
  }

  return (
    <section className="mt-14 border-t border-[#EAE4DC] pt-10">
      <div className="mb-8">
        <p className="mb-2 text-xs font-bold uppercase tracking-[0.18em] text-[#F62440]">
          Handpicked for You
        </p>

        <h2 className="font-heading text-2xl font-extrabold tracking-tight text-[#171717] sm:text-3xl">
          You May Also Like
        </h2>

        <p className="mt-2 text-sm text-[#686868]">
          Discover more styles you might love.
        </p>
      </div>

      <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-4">
        {products.map((product) => (
          <article
            key={product.id}
            className="group min-w-0 overflow-hidden rounded-2xl border border-[#EAE4DC] bg-white p-2"
          >
            {/* Product Image */}
            <div className="relative aspect-square overflow-hidden rounded-xl bg-[#F3EEE7]">
              <div className="absolute inset-0 flex items-center justify-center">
                <Footprints
                  size={48}
                  className="text-[#686868]/40"
                />
              </div>

              {product.primary_image && (
                <img
                  src={product.primary_image}
                  alt={product.name}
                  loading="lazy"
                  onError={(e) => {
                    e.currentTarget.style.display = "none";
                  }}
                  className="relative h-full w-full object-cover transition-transform duration-700 group-hover:scale-105"
                />
              )}

              <span className="absolute left-3 top-3 rounded-full bg-white px-3 py-1.5 text-[9px] font-bold tracking-wider text-[#C8102E]">
                RECOMMENDED
              </span>
            </div>

            {/* Product Information */}
            <div className="px-2 pb-2 pt-4">
              <p className="text-[10px] font-semibold uppercase tracking-[0.15em] text-[#929292]">
                {product.category_name}
              </p>

              <h3 className="mt-1 font-heading text-base font-bold text-[#171717]">
                {product.name}
              </h3>

              {Number(product.review_count || 0) > 0 &&
                product.average_rating !== null && (
                  <div className="mt-1.5 flex items-center gap-1 text-xs font-semibold text-[#171717]">
                    <Star
                      size={13}
                      className="fill-[#F59E0B] text-[#F59E0B]"
                    />
                    <span>{Number(product.average_rating).toFixed(2)}</span>
                    <span className="font-normal text-[#686868]">
                      ({product.review_count})
                    </span>
                  </div>
                )}

              <div className="mt-2 flex flex-wrap items-center gap-2">
                <p className="text-sm font-extrabold text-[#171717]">
                  ₹{Number(product.price).toLocaleString("en-IN")}
                </p>
                {(() => {
                  const pct = getDiscountPercentage(
                    product.price,
                    product.compare_at_price,
                  );
                  return pct ? (
                    <span className="rounded-full bg-[#FFF0F1] px-2 py-0.5 text-[10px] font-bold text-[#F62440]">
                      {pct}% OFF
                    </span>
                  ) : null;
                })()}
              </div>

              <Link
                to={`/shop/${product.id}`}
                className="mt-4 flex w-full items-center justify-center rounded-full bg-[#F62440] py-3 text-xs font-bold text-white transition hover:bg-[#D91D36]"
              >
                View Details
              </Link>
            </div>
          </article>
        ))}
      </div>
    </section>
  );
}

export default ProductRecommendations;
