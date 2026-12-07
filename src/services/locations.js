const favorites = require('../db/repositories/favorites');
const { coordinate, text } = require('../lib/validation');

const presets = [
  ['Shibuya Crossing', 'Tokyo, Japan', 35.659494, 139.700556],
  ['Central Park (Bethesda Terrace)', 'New York, USA', 40.773841, -73.970846],
  ['Pier 39', 'San Francisco, USA', 37.808673, -122.409821],
  ['Myeongdong', 'Seoul, South Korea', 37.563656, 126.982969],
  ['Big Ben & Westminster', 'London, UK', 51.500729, -0.124625],
  ['Eiffel Tower', 'Paris, France', 48.858370, 2.294481],
  ['Taipei 101', 'Taipei, Taiwan', 25.033964, 121.564468],
  ['Marina Bay Sands', 'Singapore', 1.283400, 103.860700],
  ['Sydney Opera House', 'Sydney, Australia', -33.856784, 151.215297],
].map(([name, subtitle, latitude, longitude]) => ({ id: `${latitude},${longitude}`, name, subtitle, latitude, longitude }));

async function list(user) { return { presets, favorites: await favorites.list(user) }; }
async function save(user, input) {
  const point = coordinate(input);
  const name = text(input.name, 'Place name', 120);
  return favorites.create(user, { ...point, name, subtitle: String(input.subtitle || '').trim().slice(0, 160) });
}
async function remove(user, id) { return favorites.remove(user, id); }
module.exports = { list, save, remove };
