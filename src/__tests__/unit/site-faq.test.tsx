import { fireEvent, render, screen } from '@testing-library/react';
import FAQPage from '@/app/faq/page';
import { FAQSection as HomeFAQSection } from '@/components/home/faq-section';
import { GENERAL_FAQS, HOME_FAQS, CANVAS_FAQS, LIBRARY_FAQS, COMMUNITY_FAQS, PROFILE_FAQS, FEEDBACK_FAQS } from '@/data/faq';

const helpItems = GENERAL_FAQS.flatMap(category => category.items);

it('publishes exactly the Help Center questions and answers in FAQPage structured data', () => {
  const { container } = render(<FAQPage />);
  const schemas = Array.from(container.querySelectorAll('script[type="application/ld+json"]'));
  const faq = schemas.map(script => JSON.parse(script.textContent ?? '{}')).find(schema => schema['@type'] === 'FAQPage');

  expect(faq?.mainEntity).toEqual(helpItems.map(item => ({
    '@type': 'Question',
    name: item.question,
    acceptedAnswer: { '@type': 'Answer', text: item.answer },
  })));
  expect(new Set(helpItems.map(item => item.question)).size).toBe(helpItems.length);

  for (const category of GENERAL_FAQS) {
    for (const item of category.items) {
      const trigger = screen.getByRole('button', { name: item.question });
      fireEvent.click(trigger);
      expect(screen.getByText(item.answer)).toBeVisible();
    }
  }
});

it('reuses canonical Help Center answers on the Home page and other surfaces', () => {
  for (const item of HOME_FAQS) {
    expect(helpItems).toContain(item);
  }
  for (const items of [CANVAS_FAQS, LIBRARY_FAQS, COMMUNITY_FAQS, PROFILE_FAQS, FEEDBACK_FAQS]) {
    for (const item of items) {
      const canonical = helpItems.find(entry => entry.question === item.question);
      if (canonical) expect(item).toBe(canonical);
    }
  }
  render(<HomeFAQSection />);
  const first = HOME_FAQS[0];
  fireEvent.click(screen.getByRole('button', { name: first.question }));
  expect(screen.getByText(first.answer)).toBeVisible();
});

it('offers guest recovery before signed-in provider troubleshooting', () => {
  const answer = helpItems.find(item => item.question === 'What should I do if generation fails?')?.answer;
  expect(answer).toMatch(/^As a guest, try again later or open the Canvas tour without an account or AI key\./);
  expect(answer).toContain('If you are signed in, check your provider connection in Profile');
  expect(answer).toContain('check your Pollen balance');
});
