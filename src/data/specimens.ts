export const samples = [
  {
    difficulty: 'Easy',
    title: 'Website redesign',
    note: 'A vague one-liner',
    text: 'Build a modern website quickly.',
  },
  {
    difficulty: 'Easy',
    title: 'Developer portfolio',
    note: 'Specific requirements',
    text: 'Create a 5-page portfolio site in React by 15 January. I will provide images.',
  },
  {
    difficulty: 'Advanced',
    title: 'Coffee shop store',
    note: 'A mixed client brief',
    text: 'Hey team, we need a sleek e-commerce landing page and shop catalog for our coffee roastery ASAP. Must work smoothly on mobile and include a wholesale inquiry form. Keep checkout super simple, and we can figure out the product photos and launch copy later.',
  },
  {
    difficulty: 'Advanced',
    title: 'Event launch',
    note: 'Conflicting deadlines',
    text: 'Build a website for our design conference. Pages: Home, Speakers, Tickets. Include a booking form. Launch by 12 June 2027. Our sponsor expects launch by 19 June 2027.',
  },
  {
    difficulty: 'Medium',
    title: 'Bakery catalog',
    note: 'Explicit exclusions',
    text: 'Build a website for our bakery. Pages: Home, Menu, Contact. Include a contact form. No checkout or online payments. We will supply photos and copy.',
  },
  {
    difficulty: 'Medium',
    title: 'Studio website',
    note: 'Complete brief',
    text: 'Build a website for our photography studio. Pages: Home, Portfolio, Contact. Include a contact form. We will provide copy and images. Launch by 12 June 2027. Done when the form sends an email to our studio.',
  },

  {
    difficulty: 'Advanced',
    title: 'Scope reversal',
    note: 'Feature included and then explicitly removed',
    text: 'Build a portfolio website. Include a login system. Actually, remove the login system completely. The final website must have Home, About and Contact pages.',
  },
  {
    difficulty: 'Advanced',
    title: 'Ambiguous ownership',
    note: 'Unclear responsibility for content and assets',
    text: 'Build a website for our clothing brand. We have some product photos, but our team may need you to create additional images. We will probably provide the website content later. The launch date is not decided.',
  },
  {
    difficulty: 'Easy',
    title: 'Missing project details',
    note: 'Features specified but key decisions absent',
    text: 'Create an online learning platform with student registration, course listings, video lessons and a dashboard. We have not decided the technology, budget, launch date or payment method.',
  },
  {
    difficulty: 'Medium',
    title: 'Explicit final page list',
    note: 'Tests extraction of pages from natural language',
    text: 'Build a company website. The final website must have Home, About, Services and Contact pages. Use React. We will provide the logo and written content.',
  },
];

export const sampleReplies: Record<string, string> = {
  'Build a modern website quickly.':
    'Pages: Home, Services, About, and Contact. Include a contact form and booking system. Visual references: like linear.app and stripe.com. We will provide final copy and images. Launch date is 20 June 2027. Done when the contact form delivers emails and passes mobile checks.',
  'Create a 5-page portfolio site in React by 15 January. I will provide images.':
    'Pages: Home, Projects, Case Study, About, and Contact. Include a contact form. We will provide written copy too. Done when all five pages pass desktop and mobile checks.',
  'Hey team, we need a sleek e-commerce landing page and shop catalog for our coffee roastery ASAP. Must work smoothly on mobile and include a wholesale inquiry form. Keep checkout super simple, and we can figure out the product photos and launch copy later.':
    'Pages: Home, Shop, Wholesale, and About. Our team will supply product photos and written copy. Launch date is 10 July 2027. No user accounts or subscriptions. Done when wholesale inquiries arrive in our inbox and checkout works on mobile.',
};

export const defaultSampleReply =
  'Pages: Home, Services, and Contact. Include a contact form. We will provide written copy and images. Launch date is 25 June 2027. Done when every page loads cleanly on mobile and the contact form sends an email.';

export const sampleRevisions: Record<string, string> = {
  'Build a modern website quickly.':
    'Build a company website in React. Pages: Home, Services, Portfolio, and Contact. Include a contact form and blog section. No checkout or user accounts. We will provide copy and images. Launch date is 30 June 2027.',
  'Create a 5-page portfolio site in React by 15 January. I will provide images.':
    'Create a 7-page portfolio site in Next.js by 28 January. Include a contact form and blog section. No login. I will provide images and written copy.',
  'Build a website for our bakery. Pages: Home, Menu, Contact. Include a contact form. No checkout or online payments. We will supply photos and copy.':
    'Build a website for our bakery. Pages: Home, Menu, Catering, Contact. Include a contact form and booking form. No online payments. We will supply photos and copy. Launch date is 18 July 2027.',
};

export function getSampleReply(originalRequest: string): string {
  return sampleReplies[originalRequest.trim()] ?? defaultSampleReply;
}

export function getSampleRevision(originalRequest: string): string {
  const exact = sampleRevisions[originalRequest.trim()];
  if (exact) return exact;
  return (
    originalRequest.trim() +
    ' Update: also include a blog section and booking form. No login. Revised launch date is 30 July 2027.'
  );
}
