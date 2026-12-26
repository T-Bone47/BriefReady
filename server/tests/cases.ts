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
