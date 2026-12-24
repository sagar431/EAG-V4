export function wordStats(text) {
  const words = text.toLocaleLowerCase().match(/[\p{L}\p{N}]+(?:['’][\p{L}\p{N}]+)*/gu) || [];
  const counts = new Map();
  for (const word of words) if (word.length > 2) counts.set(word, (counts.get(word) || 0) + 1);
  return {
    words: words.length,
    characters: [...text].length,
    compact: [...text.replace(/\s/g, '')].length,
    sentences: [...new Intl.Segmenter(undefined, { granularity: 'sentence' }).segment(text.trim())].length,
    paragraphs: text.trim() ? text.trim().split(/\n\s*\n/).length : 0,
    keywords: [...counts].sort((a, b) => b[1] - a[1]).slice(0, 10),
  };
}
export function gradientCss(type, angle, stops) {
  const prefix = { linear: angle + 'deg', radial: 'circle', conic: 'from ' + angle + 'deg' }[type];
  return (
    type +
    '-gradient(' +
    [prefix, ...[...stops].sort((a, b) => a.at - b.at).map((s) => s.color + ' ' + s.at + '%')].join(', ') +
    ')'
  );
}
export const entropy = (count, choices) => count * Math.log2(choices);
export const words =
  'acorn amber apple apron arch arrow ash atlas autumn axle badge basil basin bay beach bean bear beech bell berry birch bird blade bloom blue boat bolt bone book bowl box brick brook brush bulb cabin cactus cake canal cape cedar chalk charm cherry chess chest clay cliff clock cloud clove coast cocoa comet coral cork corn crane creek crest crown cube dawn deer delta dew dock dove drum dune dusk eagle earth east echo elm ember fern field fig flint flock foam fog fork fox frost fruit gale gate gem glass glen gold grape grass grove gull harbor hare hawk hazel hedge hill honey hook horn horse ice ink iris isle ivory jade jar jay juniper kite kiwi lake lamp lark leaf lemon lens lily lime linen lion loom lotus maple marble marsh mast meadow mint moon moss moth mouse nest north nut oak oat ocean olive onyx orbit orchid otter owl palm panda paper park path peach pearl pebble pine pond pool poppy port prism quartz quill rain raven reed reef ridge river robin rock root rose ruby sage sail sand satin seed shade shark shell shore silk slate snow soap soil solar song south spark spear spice spine spoon spring spruce star steam steel stem stone stork storm stream sugar sun surf swan table thorn thread tide tiger tile toast tower trail tree tulip vine violet wave wax west whale wheat wheel willow wind wing wolf wood wool wren yard yarn zinc'.split(
    ' '
  );
