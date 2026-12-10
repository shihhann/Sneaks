
const benefits = [
  {
    title: "Free Shipping",
    description: "Free delivery on orders above ₹2,999.",
    image: "/images/benefits/free-shipping.png",
  },
  {
    title: "Secure Payments",
    description: "Safe and encrypted checkout.",
    image: "/images/benefits/secure-payments.png",
  },
  {
    title: "Easy Returns",
    description: "Hassle-free returns within 7 days.",
    image: "/images/benefits/easy-returns.png",
  },
  {
    title: "Customer Support",
    description: "We're here to help, anytime.",
    image: "/images/benefits/customer-support.png",
  },
];

function WhyShopSection() {
  return (
    <section
      className="relative flex min-h-[420px] w-full items-center overflow-hidden bg-[#F8EDE4] bg-cover bg-center bg-no-repeat px-5 py-12 sm:px-8 lg:min-h-[390px] lg:px-12 lg:py-14"
      style={{
        backgroundImage: "url('/images/about/about-banner.png')",
      }}
    >
      <div className="mx-auto grid w-full max-w-[1440px] items-center lg:grid-cols-[0.85fr_1.15fr]">
        {/* Left Side - Background Image Space */}
        <div className="hidden lg:block" />

        {/* Right Side - Content */}
        <div className="relative z-10">
          <div className="mb-7 text-center">
            <h2 className="font-heading text-3xl font-extrabold tracking-tight text-[#171717] sm:text-4xl">
              Why Shop With{" "}
              <span className="text-[#F62440]">Sneaks?</span>
            </h2>

            <p className="mt-3 text-sm text-[#686868]">
              A better sneaker shopping experience, every step of the way.
            </p>
          </div>

          {/* Benefit Cards */}
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            {benefits.map((benefit) => (
              <div
                key={benefit.title}
                className="flex min-w-0 flex-col items-center rounded-2xl border border-white/80 bg-white/90 px-3 py-4 text-center shadow-sm backdrop-blur-sm transition-transform duration-300 hover:-translate-y-1"
              >
                <div className="flex h-16 w-full items-center justify-center sm:h-20">
                  <img
                    src={benefit.image}
                    alt=""
                    loading="lazy"
                    className="h-full w-full object-contain"
                  />
                </div>

                <h3 className="mt-3 text-xs font-extrabold text-[#171717] sm:text-sm">
                  {benefit.title}
                </h3>

                <p className="mt-1 text-[10px] leading-4 text-[#686868] sm:text-xs">
                  {benefit.description}
                </p>
              </div>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}

export default WhyShopSection;
