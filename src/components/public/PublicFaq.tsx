import { useState } from "react";
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from "@/components/ui/accordion";
import { Input } from "@/components/ui/input";

const answers = [
  {
    topic: "Listing",
    question: "Is basic listing free?",
    answer:
      "Yes. A basic listing has no listing fee or automatic expiry while the property remains available. Optional services and promotion have separate prices shown before you commit.",
  },
  {
    topic: "Guided visits",
    question: "How do I book a guided visit or Property Tour?",
    answer:
      "Request a visit from a property page or select up to three properties from My Shortlist. Nimra coordinates access, proposes a time and shares the final fee. Your request becomes a booking after the required confirmations and, when applicable, payment verification.",
  },
  {
    topic: "Guided visits",
    question: "What determines the visit fee?",
    answer:
      "The fee is based on the farthest selected property by verified one-way driving distance from Nimra’s service landmark. Visits where every property is within 5 km are free. If a distance is missing, Nimra verifies it before confirming your quote.",
  },
  {
    topic: "Guided visits",
    question: "Can I change or cancel a visit?",
    answer:
      "Open the request in My Visits to see the available options. Refund and rebooking eligibility depend on the terms you accepted and the circumstances of the change.",
  },
  {
    topic: "Brokerage",
    question: "How is brokerage calculated at closing?",
    answer:
      "For rentals, Owners pay no brokerage and Seekers pay one month’s agreed base rent less 10%. At ₹15,000 monthly base rent, brokerage is ₹13,500. If you paid an eligible ₹150 visit fee, you pay ₹13,350 at closing. For resale, the Owner and Seeker each pay 1% of the final purchase value on a successful transaction.",
  },
  {
    topic: "Brokerage",
    question: "Does the visit fee count toward brokerage?",
    answer:
      "An eligible verified visit fee from the same property search counts toward final brokerage once if you complete an eligible deal through Nimra. For example, a ₹250 visit fee applied to ₹15,000 brokerage leaves ₹14,750 to pay.",
  },
  {
    topic: "Owner services",
    question: "Can Nimra help with photos or promotion?",
    answer:
      "Use Owner services to see available options and request help. Nimra will confirm the price and details when it prepares the proposal.",
  },
  {
    topic: "Account and privacy",
    question: "Who can see my contact details?",
    answer:
      "Nimra coordinates communication and property access. Public listings show an approximate location and do not display private Owner contact details or access instructions.",
  },
] as const;

export function PublicFaq() {
  const [search, setSearch] = useState("");
  const query = search.trim().toLowerCase();
  const filtered = answers.filter((row) =>
    [row.topic, row.question, row.answer].some((value) => value.toLowerCase().includes(query)),
  );
  const topics = [...new Set(filtered.map((row) => row.topic))];
  return (
    <section id="faq" className="mx-auto mt-12 max-w-4xl scroll-mt-24 px-4 md:mt-16">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-2xl font-semibold tracking-tight text-primary md:text-3xl">
          Common questions
        </h2>
        <Input
          className="w-full sm:max-w-60"
          type="search"
          placeholder="Search questions"
          aria-label="Search questions"
          value={search}
          onChange={(event) => setSearch(event.target.value)}
        />
      </div>
      {topics.length ? (
        <div className="mt-4 space-y-4">
          {topics.map((topic) => (
            <section key={topic}>
              <h3 className="text-sm font-semibold text-primary">{topic}</h3>
              <Accordion type="multiple">
                {filtered
                  .filter((row) => row.topic === topic)
                  .map(({ question, answer }) => (
                    <AccordionItem key={question} value={question}>
                      <AccordionTrigger className="min-h-11 py-2 text-left">
                        {question}
                      </AccordionTrigger>
                      <AccordionContent className="text-muted-foreground">
                        {answer}
                      </AccordionContent>
                    </AccordionItem>
                  ))}
              </Accordion>
            </section>
          ))}
        </div>
      ) : (
        <p className="mt-5 text-sm text-muted-foreground" role="status">
          No questions match your search.
        </p>
      )}
    </section>
  );
}
