
import { Link } from "react-router";

function HomeHero() {
  return (
    <section
      className="relative flex min-h-[360px] w-full items-center overflow-hidden bg-[#E9DCCB] bg-cover bg-center bg-no-repeat sm:min-h-[420px] lg:min-h-[500px]"
      style={{
        backgroundImage: "url('/images/hero/hero-banner.png')",
      }}
    >
      {/* Text Overlay */}
      <div className="relative z-10 mx-auto w-full max-w-[1440px] px-6 py-12 sm:px-10 lg:px-14">
        <div className="max-w-[580px]">
          <h1 className="font-heading text-4xl font-extrabold leading-[1.12] tracking-tight text-[#171717] sm:text-5xl lg:text-[58px]">
            Find Your Style.
            <br />
            Make Every{" "}
            <span className="text-[#F62440]">Step Count.</span>
          </h1>

          <p className="mt-4 max-w-[390px] text-sm leading-6 text-[#686868] sm:text-base">
            Discover premium sneakers designed for comfort, style,
            and everyday movement.
          </p>

          {/* CTA Buttons */}
          <div className="mt-7 flex flex-wrap items-center gap-3">
            <Link
              to="/shop"
              className="inline-flex min-h-11 items-center justify-center rounded-full bg-[#F62440] px-7 text-sm font-semibold text-white transition-colors hover:bg-[#D91D36]"
            >
              Shop Sneakers
            </Link>

            <Link
              to="/new-arrivals"
              className="inline-flex min-h-11 items-center justify-center rounded-full bg-white px-7 text-sm font-semibold text-[#F62440] transition-colors hover:bg-[#FFF0F1]"
            >
              Explore Collection
            </Link>
          </div>
        </div>
      </div>
    </section>
  );
}

export default HomeHero;
