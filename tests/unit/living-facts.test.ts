import { describe, expect, it } from 'vitest';
import { unsupported } from '../../src/living/facts';

// Everything here is made up.
const p = (text: string, date = '2026-12-27') => [{ text, date }];

const HELD: [line: string, passage: string][] = [
  // Numbers, however they are written.
  ['The order is 250 pieces.', 'Umorder kami ng 250 piraso.'],
  ['The budget is 12,500 pesos.', 'Budget natin 12.5k pesos lang.'],
  ['The budget is ₱1,500,000.', 'Budget: P1.5M'],
  ['Delivery takes 3 days.', 'Tatlong araw daw ang delivery.'],
  ['Delivery takes three days.', 'Delivery is in 3 days.'],
  ['We need 25 boxes.', 'kailangan natin ng twenty-five boxes'],
  ['The deposit is 50%.', '50 percent ang deposit'],
  // Dates.
  ['Payment is due on January 14.', 'Bayaran sa Enero 14 ang balanse.'],
  ['Payment is due on Jan 14, 2027.', 'Payment due Jan 14.'],
  ['Payment is due on 14 January.', 'due 1/14'],
  ['The quote came on Dec 27.', 'Dumating na yung quote.'],
  ['The meeting moved to Friday.', 'Lipat sa Biyernes ang meeting.'],
  ['The call is at 2 PM.', 'Call at 2pm.'],
  ['The call is at 14:00.', 'Call at 2:00 PM.'],
  ['The hearing is in March.', 'Sa Marso na ang hearing.'],
  // Names, links, codes.
  ['Cruz Trading confirmed the order.', 'Nag-confirm na si Cruz Trading ng order.'],
  ['Kailangan pang bayaran si Mara.', 'di pa bayad si mara'],
  ['The file is at https://example.com/a.', 'Nandito: https://example.com/a.'],
  ['PO-4471 covers the gravel.', 'gravel is under PO-4471'],
  ['Ask @mara about #cele.', 'tanong kay @mara re #cele'],
  // Words that start a line are not names, and nor is an ordinary sentence.
  ['Delivery is still waiting for approval.', 'wala pang approval yung delivery'],
  ['Hinihintay pa ang approval.', 'wala pang approval'],
  ['It may rain during the pour.', 'baka umulan habang nagbubuhos, it may rain during the pour'],
];

const REFUSED: [line: string, passage: string][] = [
  ['The order is 260 pieces.', 'Umorder kami ng 250 piraso.'],
  ['The budget is 125,000 pesos.', 'Budget natin 12.5k pesos lang.'],
  ['The budget is $12,500.', 'Budget natin 12,500 pesos lang.'],
  ['The budget is 12,500 dollars.', 'Budget natin ₱12,500.'],
  ['Delivery takes 3 weeks.', 'Tatlong araw daw ang delivery.'],
  ['Delivery takes four days.', 'Delivery is in 3 days.'],
  ['The deposit is 50%.', 'Deposit: 50 boxes'],
  ['Payment is due on January 21.', 'Bayaran sa Enero 14 ang balanse.'],
  ['Payment is due on February 14.', 'Payment due Jan 14.'],
  ['Payment is due on Jan 14, 2029.', 'Payment due Jan 14.'],
  // A date worked out from "tomorrow" is not in the passage.
  ['Payment is due on Dec 28.', 'bayaran bukas'],
  ['The meeting moved to Thursday.', 'Lipat sa Biyernes ang meeting.'],
  ['The call is at 3 PM.', 'Call at 2pm.'],
  ['The call is at 2 AM.', 'Call at 2pm.'],
  ['The hearing is in April.', 'Sa Marso na ang hearing.'],
  ['Reyes Trading confirmed the order.', 'Nag-confirm na si Cruz Trading ng order.'],
  ['The order was confirmed by Maria.', 'the supplier confirmed the order'],
  ['Maria confirmed the order.', 'the supplier confirmed the order'],
  ['Kailangan pang bayaran si jun.', 'di pa bayad yung supplier'],
  ['The file is at https://example.com/b.', 'Nandito: https://example.com/a'],
  ['See supplier.ph for prices.', 'prices are on their site'],
  ['PO-4417 covers the gravel.', 'gravel is under PO-4471'],
  ['Ask @nilo about it.', 'tanong kay @mara'],
  ['The order costs 500.', 'the order is confirmed'],
];

describe('a line holds only what its passages hold', () => {
  it.each(HELD)('takes %s', (line, passage) => expect(unsupported(line, p(passage))).toBeNull());
  it.each(REFUSED)('refuses %s', (line, passage) => expect(unsupported(line, p(passage))).not.toBeNull());

  it('takes each claim from whichever passage holds it', () => {
    const two = [{ text: 'Cruz Trading ang supplier.', date: '2026-12-01' }, { text: 'Total is 8,000.', date: '2026-12-20' }];
    expect(unsupported('Cruz Trading quoted 8,000.', two)).toBeNull();
    expect(unsupported('Cruz Trading quoted 9,000.', two)).not.toBeNull();
  });

  it('lets a line use the page\u2019s and the owner\u2019s names', () => {
    expect(unsupported('Mara wants the draft first.', p('she wants the draft first'))).not.toBeNull();
    expect(unsupported('Mara wants the draft first.', p('she wants the draft first'), ['Mara Sample'])).toBeNull();
  });

  it('works out a year only from the passage\u2019s own day', () => {
    expect(unsupported('The exam is in March 2027.', p('exam sa Marso', '2026-12-27'))).toBeNull();
    expect(unsupported('The exam is in March 2028.', p('exam sa Marso', '2026-12-27'))).not.toBeNull();
    // Which side of the writing day is meant cannot be read from the words, so the passage's own year is taken too.
    expect(unsupported('The exam was in March 2026.', p('exam sa Marso', '2026-12-27'))).toBeNull();
    expect(unsupported('They paid in December 2026.', p('paid last December', '2027-01-03'))).toBeNull();
  });
});
