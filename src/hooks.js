import { useEffect, useLayoutEffect, useRef } from 'react';
import { useQuery } from '@tanstack/react-query';
import gsap from 'gsap';
import { api } from './services/api';

export const reduced = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

export const useLeagues = () => useQuery({ queryKey: ['leagues'], queryFn: () => api.leagues() }).data ?? [];

// Matchs en cours, rafraîchis toutes les 30 s (en pause quand l'onglet est en arrière-plan, pour économiser les quotas d'API).
export const useLive = () => useQuery({ queryKey: ['live'], queryFn: () => api.live(), refetchInterval: 30_000, staleTime: 0 }).data ?? [];

// Les éléments [data-in] entrent en cascade quand `key` change (changement de ligue, de filtre...).
export function useStagger(key) {
  const ref = useRef(null);
  useLayoutEffect(() => {
    if (reduced() || !ref.current) return;
    const ctx = gsap.context(
      () => gsap.from('[data-in]', { opacity: 0, y: 10, duration: 0.35, stagger: 0.02, ease: 'power2.out', clearProps: 'all' }),
      ref,
    );
    return () => ctx.revert();
  }, [key]);
  return ref;
}

// La couleur d'accent de toute l'interface glisse vers la teinte de la ligue affichée.
export function useAccent(hue) {
  useEffect(() => {
    if (hue == null) return;
    gsap.to(document.documentElement, { '--hue': hue, duration: reduced() ? 0 : 0.6, ease: 'power2.inOut' });
  }, [hue]);
}

// Lueur qui suit le curseur sur les cartes (souris uniquement, une seule écoute globale).
const GLOW = '.card, .match, .pod a, .board a, .facts > div, .meter > div';
export function useSpotlight() {
  useEffect(() => {
    if (!window.matchMedia('(pointer: fine)').matches || reduced()) return;
    let raf;
    const move = (e) => {
      const el = e.target.closest?.(GLOW);
      if (!el) return;
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => {
        const r = el.getBoundingClientRect();
        el.style.setProperty('--mx', `${e.clientX - r.left}px`);
        el.style.setProperty('--my', `${e.clientY - r.top}px`);
      });
    };
    document.addEventListener('pointermove', move, { passive: true });
    return () => { document.removeEventListener('pointermove', move); cancelAnimationFrame(raf); };
  }, []);
}

// Joueurs dont c'est l'anniversaire aujourd'hui + notification navigateur (une fois par jour).
export function useBirthdayAlerts() {
  const { data = [] } = useQuery({ queryKey: ['birthdays', 0], queryFn: () => api.birthdays(0) });
  useEffect(() => {
    const today = new Date().toDateString();
    if (!data.length || typeof Notification === 'undefined' || Notification.permission !== 'granted') return;
    if (localStorage.getItem('bday-seen') === today) return;
    localStorage.setItem('bday-seen', today);
    const names = data.slice(0, 3).map((p) => `${p.name} (${p.turns} ans)`).join(', ');
    new Notification('Anniversaires du jour', { body: names + (data.length > 3 ? ` et ${data.length - 3} autres` : '') });
  }, [data]);
  return data;
}

// Joueur préféré : stocké dans le profil Firestore de l'utilisateur (voir auth.jsx).
export { saveFavorites, setFavorite, useFavoriteId } from './auth';
