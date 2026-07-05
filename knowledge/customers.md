# Customers — Personas

Full detail in `docs/PRD.md` §3. Summarized here for quick reference under this system's knowledge base.

## Guest Persona

Planning an event (wedding function, corporate gathering, family celebration) in a Tier-2/3 Indian city. Discovering venues via search, not personal network. Price-sensitive in a specific way: not looking for the cheapest option, looking for the *real* price rather than a broker's opening offer with negotiation margin built in. Comfortable with UPI as a primary payment method — this is an assumption the entire payment architecture depends on, not an incidental detail. Needs confidence a venue matches its listing before paying an advance, since that confidence is exactly what's structurally missing from broker-mediated discovery today.

## Host Persona

Owns or manages a venue — banquet hall, farmhouse, resort — currently reliant on brokers or word-of-mouth for bookings. Commission erosion (10–20% per booking to a broker) is a real, felt cost, not an abstract one. Not necessarily technical: onboarding must work from a phone, assuming a WhatsApp/SMS-reachable contact rather than deep digital literacy or a laptop. The value proposition to this persona is inbound demand, not a listing — a directory entry with no leads is worthless to this person regardless of how well-designed it is.

## Admin Persona

Currently a single person (the founder) moderating listings for authenticity and monitoring the funnel. Not yet a multi-person role — see the multi-admin custom-claims work referenced in `knowledge/decisions.md`.

## What's Deliberately Not a Persona Yet

There is no "reviewer" or "repeat guest" persona built out yet, because there isn't enough completed-booking volume for either to be a real behavioral pattern rather than a guess. Adding a persona ahead of the data that would justify it is the same mistake as building a feature ahead of the inventory that would justify it (see `agents/builder.md`'s population-threshold principle).
