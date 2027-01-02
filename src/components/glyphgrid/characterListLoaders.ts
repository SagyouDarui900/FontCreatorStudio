import { useEffect, useMemo, useState } from 'react';
import {
  isKanjiDictionaryLoaded,
  loadKanjiDictionary,
} from '../../data/kanjiDictionary';
import {
  getCharacterListChars,
  getRadicalSections,
  loadHentaiganaChars,
  loadJisLevel3Chars,
  loadJisLevel4Chars,
  loadRadicalSections,
  type CharacterListGroupId,
  type CharacterListItem,
  type RadicalSection,
} from './characterListData';

export function useCharacterListGroupData(
  activeGroup: CharacterListGroupId,
  searchQuery: string
) {
  const [loadedRadicalSections, setLoadedRadicalSections] = useState<RadicalSection[]>(() =>
    getRadicalSections()
  );
  const [loadedHentaigana, setLoadedHentaigana] = useState<CharacterListItem[]>(() =>
    getCharacterListChars('hentaigana')
  );
  const [loadedJis3, setLoadedJis3] = useState<CharacterListItem[]>(() =>
    getCharacterListChars('jis_3')
  );
  const [loadedJis4, setLoadedJis4] = useState<CharacterListItem[]>(() =>
    getCharacterListChars('jis_4')
  );
  const [kanjiDictLoaded, setKanjiDictLoaded] = useState<boolean>(() =>
    isKanjiDictionaryLoaded()
  );
  const [isLazyLoading, setIsLazyLoading] = useState(false);

  const isKanjiGroup =
    activeGroup === 'kyoiku' ||
    activeGroup === 'grade1' ||
    activeGroup === 'grade2' ||
    activeGroup === 'grade3' ||
    activeGroup === 'grade4' ||
    activeGroup === 'grade5' ||
    activeGroup === 'grade6' ||
    activeGroup === 'joyo' ||
    activeGroup === 'jinmeiyo' ||
    activeGroup === 'jis_1' ||
    activeGroup === 'jis_2' ||
    activeGroup === 'jis_3' ||
    activeGroup === 'jis_4' ||
    activeGroup === 'compat_variants' ||
    activeGroup === 'radical';

  useEffect(() => {
    if (kanjiDictLoaded) return;
    if (!isKanjiGroup && searchQuery.trim() === '') return;
    let cancelled = false;
    void loadKanjiDictionary()
      .then(() => {
        if (!cancelled) setKanjiDictLoaded(true);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [isKanjiGroup, searchQuery, kanjiDictLoaded]);

  useEffect(() => {
    let cancelled = false;
    if (activeGroup === 'radical' && loadedRadicalSections.length === 0) {
      setIsLazyLoading(true);
      void loadRadicalSections()
        .then((sections) => {
          if (!cancelled) setLoadedRadicalSections(sections);
        })
        .catch(() => {})
        .finally(() => {
          if (!cancelled) setIsLazyLoading(false);
        });
      return () => {
        cancelled = true;
      };
    }
    if (activeGroup === 'hentaigana' && loadedHentaigana.length === 0) {
      setIsLazyLoading(true);
      void loadHentaiganaChars()
        .then((items) => {
          if (!cancelled) setLoadedHentaigana(items);
        })
        .catch(() => {})
        .finally(() => {
          if (!cancelled) setIsLazyLoading(false);
        });
      return () => {
        cancelled = true;
      };
    }
    if (activeGroup === 'jis_3' && loadedJis3.length === 0) {
      setIsLazyLoading(true);
      void loadJisLevel3Chars()
        .then((items) => {
          if (!cancelled) setLoadedJis3(items);
        })
        .catch(() => {})
        .finally(() => {
          if (!cancelled) setIsLazyLoading(false);
        });
      return () => {
        cancelled = true;
      };
    }
    if (activeGroup === 'jis_4' && loadedJis4.length === 0) {
      setIsLazyLoading(true);
      void loadJisLevel4Chars()
        .then((items) => {
          if (!cancelled) setLoadedJis4(items);
        })
        .catch(() => {})
        .finally(() => {
          if (!cancelled) setIsLazyLoading(false);
        });
      return () => {
        cancelled = true;
      };
    }
    setIsLazyLoading(false);
    return undefined;
  }, [
    activeGroup,
    loadedRadicalSections.length,
    loadedHentaigana.length,
    loadedJis3.length,
    loadedJis4.length,
  ]);

  const flatChars = useMemo(() => {
    if (activeGroup === 'radical') return [];
    if (activeGroup === 'hentaigana') return loadedHentaigana;
    if (activeGroup === 'jis_3') return loadedJis3;
    if (activeGroup === 'jis_4') return loadedJis4;
    return getCharacterListChars(activeGroup);
  }, [activeGroup, loadedHentaigana, loadedJis3, loadedJis4]);

  const radicalSections = useMemo(
    () => (activeGroup === 'radical' ? loadedRadicalSections : []),
    [activeGroup, loadedRadicalSections]
  );

  return {
    flatChars,
    radicalSections,
    kanjiDictLoaded,
    isLazyLoading,
  };
}
