import Footer from "@/components/Footer";
import Nav from "@/components/Nav";
import CompanyWall from "@/components/landing/CompanyWall";
import Demo from "@/components/landing/Demo";
import Faq from "@/components/landing/Faq";
import Features from "@/components/landing/Features";
import FinalCta from "@/components/landing/FinalCta";
import Hero from "@/components/landing/Hero";
import Privacy from "@/components/landing/Privacy";
import JsonLd from "@/components/seo/JsonLd";
import { setRequestLocale } from "next-intl/server";
import { resolveLocale } from "@/lib/locale";
import { organizationJsonLd } from "@/lib/seo";

type Props = {
  params: Promise<{ locale: string }>;
};

export default async function LandingPage({ params }: Props) {
  const { locale } = await params;
  setRequestLocale(resolveLocale(locale));

  return (
    <div className="landing-page">
      <Nav variant="landing" />
      <JsonLd data={organizationJsonLd()} />
      <main>
        <Hero />
        <CompanyWall />
        <Demo />
        {/* These four rows are close-ups of what the recording above just
            showed, which is why they sit directly under it. The questions
            come after them because they are all follow-ups to a claim made
            above, and the CTA comes last because it is the only thing on the
            page asking for something. */}
        <Features />
        {/* Privacy lands between the rows and the questions, and the order is
            the argument: the brief ranked saying what the product does above
            promising how it behaves, so this cannot precede Features -- and
            two of the questions below are themselves privacy answers, so it
            cannot follow them either. */}
        <Privacy />
        <Faq />
        <FinalCta />
      </main>
      <Footer variant="landing" />
    </div>
  );
}
