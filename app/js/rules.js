const responses = [
  'Stop the run', 'Not past you', 'Watch the belly', "Don't stop till you score",
  'Together we thrive', 'You run or you sit', 'Always stay in', 'Learn to be great', 'That ball is mine',
];

export const RULES = responses.map((response, index) => {
  const n = index + 1;
  return { n, call: n === 7 ? 'Rule 7' : 'Rule number ' + n, response };
});
