import { DEFAULT_SETTINGS, saveSettings } from '@/settings/settings';

import { placePicture, placePictureFile, startPlacePicturesController } from './place-pictures';

describe('placePicture', () => {
  it('finds the picture of a country and of a city by the names Codeforces writes', () => {
    expect(placePicture('India', null)).toEqual({ key: 'in', landmark: 'Ghats of Varanasi', isSide: false });
    expect(placePicture('India', 'New Delhi')?.key).toBe('in-new-delhi');
    expect(placePicture('Colombia', 'Bogotá')?.key).toBe('co-bogota');
    expect(placePicture('China', "Xi'an")?.key).toBe('cn-xi-an');
  });

  it.each([
    ['Russia', 'Saint Petersburg', 'ru-st-petersburg'],
    ['India', 'Bangalore', 'in-bengaluru'],
    ['Egypt', 'Mansoura', 'eg-al-mansurah'],
  ])('knows another name of a city: %s, %s', (country, city, key) => {
    expect(placePicture(country, city)?.key).toBe(key);
  });

  it('has none for a place without a file, and never the one of the country for a city', () => {
    expect(placePicture('Kuwait', null)).toBeNull();
    expect(placePicture('India', 'Rajkot')).toBeNull();
    expect(placePicture('India', '')).toBeNull();
    expect(placePicture('Russia', 'New Delhi')).toBeNull();
    expect(placePicture('Atlantis', null)).toBeNull();
  });

  it('gives one address per picture, in the package', () => {
    expect(placePictureFile('in')).toBe('in.avif');
  });

  it('says which pictures have no good cut for the whole width of the head', () => {
    expect(placePicture('Netherlands', null)?.isSide).toBe(true);
    expect(placePicture('Japan', null)?.isSide).toBe(false);
  });
});

describe('startPlacePicturesController', () => {
  const isOff = () => document.documentElement.hasAttribute('data-oc-place-pictures-off');

  it('is on by default, follows the switch, and is off from the first paint of the next page', async () => {
    expect(DEFAULT_SETTINGS.placePictures).toBe(true);
    startPlacePicturesController();
    expect(isOff()).toBe(false);
    await saveSettings({ placePictures: false });
    await vi.waitFor(() => {
      expect(isOff()).toBe(true);
    });

    document.documentElement.removeAttribute('data-oc-place-pictures-off');
    startPlacePicturesController();
    expect(isOff()).toBe(true);
    await saveSettings({ placePictures: true });
    await vi.waitFor(() => {
      expect(isOff()).toBe(false);
    });
    expect(localStorage.getItem('oc-place-pictures-off')).toBeNull();
  });
});
