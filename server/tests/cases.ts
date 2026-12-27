// Synthetic examples. Labels are written separately from the matching logic.
// Clear cases list every expected confirmed field with its literal source quote.
export const clear = [
  ['Build a website with a contact form for my dental practice.', 'Project:website', 'Features:contact form'],
  ['Our bookstore needs an online store with search and checkout.', 'Project:online store', 'Features:search', 'Features:checkout'],
  ['Create a portfolio site. Pages: Work, About, Contact.', 'Project:portfolio site', 'Pages:Pages: Work, About, Contact'],
  ['We need a web app with login and password reset.', 'Project:web app', 'Features:login', 'Features:password reset'],
  ['Build a landing page by 20 June 2027.', 'Project:landing page', 'Deadline:by 20 June 2027'],
  ['Use React and TypeScript for the dashboard.', 'Project:dashboard', 'Technology:React', 'Technology:TypeScript'],
  ['We will provide copy and images for the brochure.', 'Content owner:We will provide copy and images', 'Project:brochure'],
  ['Our storefront needs a shopping cart and guest checkout.', 'Project:storefront', 'Features:shopping cart', 'Features:guest checkout'],
  ['Create a site for the clinic. Include a booking form. Done when the team receives an email.', 'Project:site', 'Features:booking form', 'Definition of done:Done when the team receives an email'],
  ['Build the website on WordPress. I will supply the text.', 'Project:website', 'Technology:WordPress', 'Content owner:I will supply the text'],
  ['We need analytics and a newsletter signup on the landing page.', 'Project:landing page', 'Features:analytics', 'Features:newsletter signup'],
  ['Use Shopify. Enable online payments with Razorpay.', 'Technology:Shopify', 'Features:online payments', 'Features:Razorpay'],
  ['Please add file uploads to our admin panel.', 'Features:file uploads', 'Features:admin panel'],
  ['Build a website. Launch date is 2027-08-21. We will handle content.', 'Project:website', 'Deadline:Launch date is 2027-08-21', 'Content owner:We will handle content'],
  ['Make a web app for tutors. Screens: Schedule, Profile. Include live chat.', 'Project:web app', 'Pages:Screens: Schedule, Profile', 'Features:live chat'],
] as const;

// One target phrase must be uncertain and must not become an active commitment.
export const ambiguous = [
  ['Can we have a modern site for our band?', 'modern'],
  ['We need to launch ASAP for the trade fair.', 'ASAP'],
  ['Maybe add a blog next month.', 'blog'],
  ['Use React or Vue for the member portal.', 'React'],
  ['Is login optional for visitors?', 'login'],
  ['Launch by 31 February 2027.', 'by 31 February 2027'],
  ['We can provide photos once we find a photographer.', 'We can provide photos'],
  ['Make the registration process user-friendly.', 'user-friendly'],
  ['Launch by 10 July 2027 or 12 July 2027.', 'by 10 July 2027'],
  ['Would like the redesign done super quickly.', 'super quickly'],
  ['If funded, include an admin panel.', 'admin panel'],
  ['Please plan the menu now. Content later.', 'Content later'],
  ['Make the new catalogue look classy.', 'classy'],
  ['We might need online payments after launch.', 'online payments'],
  ['The new site needs a booking form or a contact form.', 'booking form'],
] as const;

// Each names one unresolved decision, including partially supplied information.
export const missing = [
  ['I need a website for my gym.', 'Pages'],
  ['Launch a 4-page site for the school.', 'Pages'],
  ['We will send photos for the site.', 'Content owner'],
  ['Build a dashboard with search.', 'Deadline'],
  ['We need a website with a booking form by 10 March 2027.', 'Definition of done'],
  ['Pages: About, Gallery. We will supply copy.', 'Features'],
  ['Please add login and a blog.', 'Project'],
  ['Make a portfolio site for my agency by 1 June 2027.', 'Features'],
  ['Use Shopify for our next collection.', 'Content owner'],
  ['Deliver a landing page soon.', 'Deadline'],
  ['Build our app. Include user accounts and order history.', 'Pages'],
  ['Website on WordPress. No checkout.', 'Features'],
  ['We need a web app. Screens: Search, Results.', 'Definition of done'],
  ['We will provide the copy. Deadline is 12 March 2027.', 'Project'],
  ['Launch a site with live chat. Our team will provide images.', 'Content owner'],
] as const;

// Request, accepted follow-up, expected unresolved conflict category (null for controls).
export const conflicts = [
  ['Build a website with login.', 'Remove login.', 'Features & Logic'],
  ['No checkout for the catalogue.', 'We now need checkout.', 'Features & Logic'],
  ['Launch by 10 May 2027.', 'Launch by 20 May 2027.', 'Timeline'],
  ['Use online payments.', 'Skip online payments.', 'Features & Logic'],
  ['We need a contact form.', 'No contact form this time.', 'Features & Logic'],
  ['Drop the shopping cart.', 'Enable the shopping cart.', 'Features & Logic'],
  ['Website due on 2027-08-18.', 'Launch date is 2027-09-01.', 'Timeline'],
  ['Please include registration.', 'Registration is not needed.', 'Features & Logic'],
  ['Add newsletter signup.', 'Remove newsletter signup.', 'Features & Logic'],
  ['No live chat on the site.', 'Enable live chat.', 'Features & Logic'],
  ['Deadline is 1 June 2027.', 'Launch on 2 June 2027.', 'Timeline'],
  ['Build a site with a CMS.', 'Include analytics.', null],
  ['We need login and search.', 'Add a contact form.', null],
  ['Launch by 15 July 2027.', 'Launch on July 15, 2027.', null],
  ['Build an online store without login.', 'Include guest checkout.', null],
] as const;

// Original, revision, expected category and change kind.
export const revisions = [
  ['Build a website.', 'Build a website with search.', 'Features & Logic', 'added'],
  ['Create a site with login.', 'Create a site.', 'Features & Logic', 'removed'],
  ['Launch by 10 May 2027.', 'Launch by 1 May 2027.', 'Timeline', 'changed'],
  ['Create a dashboard.', 'Create a dashboard in React.', 'Technical Constraint', 'added'],
  ['Build a website on Shopify.', 'Build a website.', 'Technical Constraint', 'removed'],
  ['Landing page for our cafe.', 'Landing page for our cafe by 30 May 2027.', 'Timeline', 'added'],
  ['We need a site by 4 April 2027.', 'We need a site.', 'Timeline', 'removed'],
  ['Pages: Home, About.', 'Pages: Home, About, Team.', 'Pages & Scope', 'changed'],
  ['Add a contact form.', 'Add a contact form. Done when an email arrives.', 'Definition of Done', 'added'],
  ['Build a site. We will write copy.', 'Build a site. You will write copy.', 'Content & Assets', 'changed'],
  ['Create a web app with search.', 'Please create a web app with search.', 'Features & Logic', 'unchanged'],
  ['We need a brochure.', 'We need a brochure and a website.', 'Deliverable', 'added'],
  ['We need login and analytics.', 'Keep login.', 'Features & Logic', 'removed'],
  ['Site with a booking form.', 'Site with a booking form and live chat.', 'Features & Logic', 'added'],
  ['Launch on 5 May 2027.', 'Launch on 5 May 2027. Thanks!', 'Timeline', 'unchanged'],
] as const;

export const informal = [
  ['Bhai website jaldi chahiye.', 'jaldi', 'unclear'],
  ['Shop ke liye login nahi chahiye.', 'login nahi chahiye', 'excluded'],
  ['Abhi checkout hata do please.', 'checkout hata do', 'excluded'],
  ['Sirf WhatsApp ordering chahiye.', 'WhatsApp ordering', 'confirmed'],
  ['Bhai Razorpay add karo.', 'Razorpay', 'confirmed'],
  ['Admin panel mat rakho.', 'Admin panel mat rakho', 'excluded'],
  ['Yaar launch jald se jald karna hai.', 'jald se jald', 'unclear'],
  ['Design thoda premium lagna chahiye.', 'thoda premium', 'unclear'],
  ['Pls ditch the payment stuff.', 'ditch the payment stuff', 'excluded'],
  ['Cash on delivery bhi rakhna hai.', 'Cash on delivery', 'confirmed'],
] as const;

// Exact pending children. No warning for independent alternatives.
export const dependencies = [
  ['No login. Keep password reset for existing customers.', 'password reset'],
  ['Skip authentication. Include user profiles and order history.', 'user profiles', 'order history'],
  ['No online payments. Use Razorpay.', 'Razorpay'],
  ['Skip checkout. Include a shopping cart and cash on delivery.', 'shopping cart', 'cash on delivery'],
  ['Remove registration. Keep the account dashboard.', 'account dashboard'],
  ['No payments. Include saved cards.', 'saved cards'],
  ['Drop login. Include a login page and two-factor authentication.', 'login page', 'two-factor authentication'],
  ['No online payments. Support cash on delivery.'],
  ['No login. Allow guest checkout.'],
  ['Keep checkout and online payments with Stripe.'],
] as const;

// Inject these model claims into the live response parser, without a network call.
export const fabricated = [
  ['We need a site for our flower shop.', 'Features & Logic', 'shopping cart'],
  ['Build a landing page as soon as possible.', 'Timeline', 'by 31 May 2027'],
  ['Design a booking form for our yoga class.', 'Technical Constraint', 'React'],
  ['Please set up our cafe menu.', 'Content & Assets', 'We will supply photos'],
  ['We need a portfolio site.', 'Pages & Scope', 'Pages: Gallery, Testimonials'],
] as const;

// Additional review cases. Final column specifies the expected result after review.
export const replacements = [
  ['Use Razorpay.', 'Use Stripe instead of Razorpay.', 'Stripe'],
  ['Include a booking form.', 'Replace the booking form with a contact form.', 'contact form'],
  ['Build a site with PayPal.', 'Switch from PayPal to Stripe.', 'Stripe'],
  ['Enable search.', 'Swap search for live chat.', 'live chat'],
  ['We need a blog.', 'Add a CMS instead of a blog.', 'CMS'],
  ['Add registration.', 'Replace registration with login.', 'login'],
  ['Include Stripe.', 'Maybe replace Stripe with PayPal.', 'review'],
  ['Use a contact form.', 'Replace search with analytics.', 'review'],
] as const;
export const shifts = [
  ['Launch by 1 July 2027.', 'Push the launch back by two weeks.', '2027-07-15'],
  ['Launch on 15 January 2027.', 'Bring the deadline forward by five days.', '2027-01-10'],
  ['Deadline is 2028-02-28.', 'Extend the deadline by 1 day.', '2028-02-29'],
  ['Launch by 31 December 2027.', 'Delay the launch by three days.', '2028-01-03'],
  ['Launch on March 1, 2028.', 'Move the launch 1 day earlier.', '2028-02-29'],
  ['Launch on 7 March 2027.', 'Move the deadline 2 weeks later.', '2027-03-21'],
  ['Build a portfolio site.', 'Postpone the launch by one week.', 'review'],
  ['Launch by 20 June.', 'Push the deadline back by 7 days.', 'review'],
  ['Launch by 2 July 2027.', 'Move the deadline by three days.', 'review'],
] as const;
export const unmatched = [
  ['Build a web app.', 'Make it work offline during outages.'],
  ['Build a website.', 'Can we integrate our warehouse tool?'],
  ['We need an online store.', 'Add search. Bring in the loyalty programme too.'],
  ['Use a booking form.', 'Move our training session to next Friday.'],
  ['Launch by 12 May 2027.', 'Move launch to after the holidays.'],
  ['Build a dashboard.', 'Add login and include audit logs.'],
] as const;
export const references = [
  ['Enable login and search.', 'Remove it for now.', 'login'],
  ['We need checkout and analytics.', 'Drop that one.', 'analytics'],
  ['Add a booking form and CMS.', 'Delete that feature.', 'CMS'],
  ['Include a newsletter signup.', 'Skip this feature.', 'newsletter signup'],
  ['We need registration and live chat.', 'Ditch this.', 'live chat'],
  ['Add a shopping cart and PayPal.', 'Exclude that.', 'shopping cart'],
] as const;
export const commercial = [
  ['Our budget is ₹50,000.', 'Budget', '₹50,000'],
  ['Total project fee USD 1,200.50.', 'Budget', 'USD 1,200.50'],
  ['Please quote €850 for the redesign.', 'Budget', '€850'],
  ['Budget cap £2,500.', 'Budget', '£2,500'],
  ['Design budget of INR 1,25,000.', 'Budget', 'INR 1,25,000'],
  ['Our budget is 30000 rupees.', 'Budget', '30000 rupees'],
  ['We pay 40% upfront and 60% on delivery.', 'Payment schedule', '40% upfront · 60% on delivery'],
  ['Deposit of $300 before development.', 'Payment schedule', 'Deposit of $300'],
  ['Project cost ₹60,000, ₹15,000 upfront.', 'Budget', '₹60,000'],
  ['Website budget is around $900.', 'Budget', 'To be confirmed'],
] as const;
export const risks = [
  ['Build an e-commerce website with Razorpay and login. Budget ₹50,000. Launch by 15 January 2027.',
   'Replace Razorpay with Stripe, remove login, add an admin dashboard and bring the deadline forward by five days. Same budget.', 'Earlier deadline'],
  ['Build a site with login. Budget $500.', 'Add live chat. Same budget.', 'Budget unchanged'],
  ['Include a shopping cart.', 'Add checkout and a booking form.', 'Check capacity'],
  ['Include login.', 'We need login.', 'none'],
  ['Use Stripe for billing.', 'Replace Stripe with Razorpay.', 'none'],
  ['Build a site with a CMS. Budget €400.', 'Add analytics. Budget is now €650.', 'revised budget'],
] as const;
export const archives = [
  ['Build a website with search.', 'Please add login.', 'round trip'],
  ['Launch by 3 May 2027.', 'Move the launch 2 days earlier.', 'round trip'],
  ['We need a web app.', 'Add a booking form.', 'invalid version'],
  ['Create a site with a contact form.', 'Add a blog.', 'bad span'],
  ['We need a landing page.', 'Please add checkout.', 'unexpected key'],
] as const;

// Check both the original audit and the same wording as a follow-up.
export const approvals = [
  ["We haven't approved the ₹80,000 budget yet.", "₹80,000", "unclear"],
  ["Finance hasn’t approved a budget of $3,500.", "$3,500", "unclear"],
  ["The £990 budget is still awaiting approval.", "£990", "unclear"],
  ["Budget EUR 400 is provisional.", "EUR 400", "unclear"],
  ["We never agreed to the ₹72,000 budget.", "₹72,000", "unclear"],
  ["Total price $225.50 is unconfirmed.", "$225.50", "unclear"],
  ["Proposed budget ₹1,25,000.", "₹1,25,000", "unclear"],
  ["Our $800 budget was rejected.", "$800", "unclear"],
  ["Budget of €2,000 needs board approval.", "€2,000", "unclear"],
  ["Cost £700 subject to approval.", "£700", "unclear"],
  ["Budget is USD 650 if the grant arrives.", "USD 650", "unclear"],
  ["Spend ₹42,000 only if legal agrees.", "₹42,000", "unclear"],
  ["Budget cap ₹75,000 pending finance approval.", "₹75,000", "unclear"],
  ["We didn't approve the $1,200 budget.", "$1,200", "unclear"],
  ["Total fee INR 56000 is not yet approved.", "INR 56000", "unclear"],
  ["Budget €900 hasn’t been approved.", "€900", "unclear"],
  ["40% upfront is subject to funding.", "40% upfront", "unclear"],
  ["We haven’t agreed on 20% on signing.", "20% on signing", "unclear"],
  ["Deposit of $250 needs approval.", "Deposit of $250", "unclear"],
  ["30% on delivery is tentative.", "30% on delivery", "unclear"],
] as const;

export const conditions = [
  ["Use Stripe only if we approve payments.", "Stripe", "unclear"],
  ["Add a booking form if we get funding.", "booking form", "unclear"],
  ["Use PayPal unless legal objects.", "PayPal", "unclear"],
  ["Include a blog subject to approval.", "blog", "unclear"],
  ["Use Razorpay once finance approves.", "Razorpay", "unclear"],
  ["Add analytics after client approval.", "analytics", "unclear"],
  ["Include social login provided that the pilot succeeds.", "social login", "unclear"],
  ["Add registration depending on our budget.", "registration", "unclear"],
  ["Use Shopify contingent on funding.", "Shopify", "unclear"],
  ["Launch by 3 May 2027 only if QA passes.", "by 3 May 2027", "unclear"],
  ["The client hasn’t approved live chat.", "live chat", "unclear"],
  ["Add subscriptions pending legal approval.", "subscriptions", "unclear"],
  ["If approved, use WordPress.", "WordPress", "unclear"],
  ["Add search if possible. Keep login.", "search", "unclear"],
  ["Add a CMS only if the editor requests it.", "CMS", "unclear"],
  ["Include dark mode pending sign-off.", "dark mode", "unclear"],
  ["Add a newsletter signup, subject to approval.", "newsletter signup", "unclear"],
  ["Use React if engineering agrees.", "React", "unclear"],
] as const;

export const commitments = [
  ["Use Stripe for checkout.", "Stripe", "confirmed"],
  ["Use PayPal. Add login only if approved.", "PayPal", "confirmed"],
  ["We approved the ₹80,000 budget.", "₹80,000", "confirmed"],
  ["Finance approved a budget of USD 340.25.", "USD 340.25", "confirmed"],
  ["Confirmed budget £2,350.", "£2,350", "confirmed"],
  ["Use Razorpay; the $700 budget is tentative.", "Razorpay", "confirmed"],
  ["We need login. Analytics is provisional.", "login", "confirmed"],
  ["Add live chat if approved. Keep search.", "search", "confirmed"],
  ["We will pay 60% on delivery.", "60% on delivery", "confirmed"],
  ["Add checkout and keep login.", "checkout", "confirmed"],
  ["Use Shopify for the store.", "Shopify", "confirmed"],
  ["Launch by 20 June 2027. A new CMS is conditional on approval.", "by 20 June 2027", "confirmed"],
] as const;
