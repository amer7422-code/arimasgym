/**
 * Illustrations for the dashboard welcome hero, one per message (owner-approved design, 2026-12-13).
 *
 * Colours: only the identity palette (the slate scale, white, and the functional accent colours
 * already defined in styles.css). Colours that change with the card tone are the wh-c-* classes,
 * and motion is the wh-a-* classes; both are defined in styles.css under .welcome-hero-art.
 * No inline style attributes, so the strict same-origin CSP is unaffected.
 */
import { memo, type ReactElement } from 'react';

export type WelcomeSceneId = 'coffee' | 'team' | 'iron' | 'revenue' | 'smart' | 'home' | 'istighfar' | 'smile' | 'quran';

const SCENES: Record<WelcomeSceneId, ReactElement> = {
  coffee: (
    <>
      <defs>
        <clipPath id="wh0stage">
          <rect x="20" y="24" width="360" height="200" rx="40" />
        </clipPath>
      </defs>
      <g clipPath="url(#wh0stage)">
        <defs>
          <linearGradient id="wh0m" x1="0" y1="0" x2="1" y2="0">
            <stop offset="0" stopColor="#FFFFFF" stopOpacity="1" />
            <stop offset="1" stopColor="#E2E8F0" stopOpacity="1" />
          </linearGradient>
          <linearGradient id="wh0sun" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#C98243" stopOpacity="1" />
            <stop offset="1" stopColor="#FBF2E9" stopOpacity="1" />
          </linearGradient>
          <radialGradient id="wh0g">
            <stop offset="0" stopColor="#C98243" stopOpacity="0.35" />
            <stop offset="1" stopColor="#C98243" stopOpacity="0" />
          </radialGradient>
        </defs>
        <rect className="wh-c-fill-stage wh-c-stroke-stageLine" x="20" y="24" width="360" height="200" rx="40" strokeWidth="2" />
        <circle className="wh-c-fill-backdrop" cx="200" cy="120" r="86" opacity="0.55" />
        <g transform="translate(318 66)">
          <g className="wh-a-pulse">
            <circle r="40" fill="url(#wh0g)" />
            <circle r="22" fill="url(#wh0sun)" />
          </g>
        </g>
        <rect className="wh-c-fill-shelf" x="40" y="202" width="320" height="12" rx="6" />
        <g transform="translate(78 172) scale(0.95)">
          <g className="wh-a-swing">
            <path d="M0 0 C-6 -22 -22 -30 -26 -46 C-8 -42 4 -24 0 0 Z" fill="#398A68" />
            <path d="M0 0 C6 -20 22 -32 28 -38 C24 -18 12 -8 0 0 Z" fill="#398A68" />
            <path d="M0 0 C-2 -24 2 -40 8 -54 C14 -36 8 -16 0 0 Z" fill="#398A68" />
            <path d="M-2 -6 C-8 -20 -16 -28 -20 -38" stroke="#EDF6F0" strokeWidth="1.6" fill="none" opacity="0.7" />
          </g>
          <path d="M-18 0 H18 L14 26 a6 6 0 0 1 -6 5 H-8 a6 6 0 0 1 -6 -5 Z" fill="#259B91" />
          <rect x="-20" y="-4" width="40" height="8" rx="4" fill="#259B91" />
          <rect x="-20" y="-4" width="40" height="8" rx="4" fill="#FFFFFF" opacity="0.18" />
        </g>
        <path className="wh-a-steam wh-c-stroke-steam" d="M180 78 c-10 -9 10 -16 0 -28 c-8 -9 6 -14 2 -22" strokeWidth="5" fill="none" strokeLinecap="round" />
        <path className="wh-a-steam wh-d2 wh-c-stroke-steam" d="M200 78 c-10 -9 10 -16 0 -28 c-8 -9 6 -14 2 -22" strokeWidth="5" fill="none" strokeLinecap="round" />
        <path className="wh-a-steam wh-d4 wh-c-stroke-steam" d="M220 78 c-10 -9 10 -16 0 -28 c-8 -9 6 -14 2 -22" strokeWidth="5" fill="none" strokeLinecap="round" />
        <ellipse cx="200" cy="198" rx="86" ry="11" fill="#CBD5E1" />
        <ellipse cx="200" cy="195" rx="86" ry="11" fill="#FFFFFF" />
        <ellipse cx="200" cy="194" rx="50" ry="5" fill="#E2E8F0" />
        <g className="wh-a-float">
          <path d="M262 110 c40 -6 44 56 0 58" stroke="#CBD5E1" strokeWidth="16" fill="none" strokeLinecap="round" />
          <path d="M262 110 c40 -6 44 56 0 58" stroke="#FFFFFF" strokeWidth="8" fill="none" strokeLinecap="round" />
          <path d="M134 92 H266 V138 C266 174 238 192 200 192 C162 192 134 174 134 138 Z" fill="url(#wh0m)" />
          <rect x="146" y="106" width="9" height="50" rx="4.5" fill="#FFFFFF" opacity="0.9" />
          <ellipse cx="200" cy="93" rx="66" ry="12" fill="#C98243" />
          <ellipse cx="200" cy="93" rx="66" ry="12" fill="none" stroke="#E2E8F0" strokeWidth="3" />
          <path d="M200 99 c-11 -6 -13 -14 -6 -16 c3 -1 6 1 6 3 c0 -2 3 -4 6 -3 c7 2 5 10 -6 16 z" fill="#FBF2E9" />
          <ellipse cx="181.6" cy="136.0" rx="4.6" ry="5.8" fill="#0F172A" />
          <ellipse cx="218.4" cy="136.0" rx="4.6" ry="5.8" fill="#0F172A" />
          <circle cx="183.3" cy="133.7" r="1.6" fill="#FFFFFF" />
          <circle cx="220.1" cy="133.7" r="1.6" fill="#FFFFFF" />
          <path d="M190.8 147.5 q9.2 10.3 18.4 0" stroke="#0F172A" strokeWidth="3.7" fill="none" strokeLinecap="round" />
          <ellipse cx="171.2" cy="146.3" rx="6.9" ry="4.6" fill="#C98243" opacity="0.38" />
          <ellipse cx="228.8" cy="146.3" rx="6.9" ry="4.6" fill="#C98243" opacity="0.38" />
        </g>
        <path d="M262 196 L318 186" stroke="#CBD5E1" strokeWidth="5" strokeLinecap="round" />
        <ellipse cx="326" cy="184" rx="11" ry="6" fill="#CBD5E1" transform="rotate(-10 326 184)" />
        <g transform="translate(98 200) rotate(-20) scale(1)">
          <g className="wh-a-float wh-d3">
            <ellipse rx="13" ry="9" fill="#C98243" />
            <path d="M0 -9 a13 9 0 0 1 0 18 z" fill="#0F172A" opacity="0.16" />
            <path d="M-9 0 q4.5 -4 9 0 t9 0" stroke="#FBF2E9" strokeWidth="2.4" fill="none" strokeLinecap="round" />
          </g>
        </g>
        <g transform="translate(118 206) rotate(25) scale(0.8)">
          <g className="wh-a-float wh-d1">
            <ellipse rx="13" ry="9" fill="#C98243" />
            <path d="M0 -9 a13 9 0 0 1 0 18 z" fill="#0F172A" opacity="0.16" />
            <path d="M-9 0 q4.5 -4 9 0 t9 0" stroke="#FBF2E9" strokeWidth="2.4" fill="none" strokeLinecap="round" />
          </g>
        </g>
        <g transform="translate(344 200) rotate(15) scale(0.9)">
          <g className="wh-a-float wh-d4">
            <ellipse rx="13" ry="9" fill="#C98243" />
            <path d="M0 -9 a13 9 0 0 1 0 18 z" fill="#0F172A" opacity="0.16" />
            <path d="M-9 0 q4.5 -4 9 0 t9 0" stroke="#FBF2E9" strokeWidth="2.4" fill="none" strokeLinecap="round" />
          </g>
        </g>
        <g transform="translate(114 58)">
          <path className="wh-a-twinkle wh-c-fill-spark" d="M0 -9 Q2.0 -2.0 9 0 Q2.0 2.0 0 9 Q-2.0 2.0 -9 0 Q-2.0 -2.0 0 -9 Z" />
        </g>
        <g transform="translate(288 128)">
          <path className="wh-a-twinkle wh-d3 wh-c-fill-spark" d="M0 -7 Q1.5 -1.5 7 0 Q1.5 1.5 0 7 Q-1.5 1.5 -7 0 Q-1.5 -1.5 0 -7 Z" />
        </g>
        <circle className="wh-a-twinkle wh-d2 wh-c-fill-spark" cx="150" cy="52" r="3" />
      </g>
    </>
  ),
  team: (
    <>
      <defs>
        <clipPath id="wh1stage">
          <rect x="20" y="24" width="360" height="200" rx="40" />
        </clipPath>
      </defs>
      <g clipPath="url(#wh1stage)">
        <defs>
          <linearGradient id="wh1cup" x1="0" y1="0" x2="1" y2="0">
            <stop offset="0" stopColor="#C98243" stopOpacity="1" />
            <stop offset="1" stopColor="#FBF2E9" stopOpacity="1" />
          </linearGradient>
          <linearGradient id="wh1pod" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#64748B" stopOpacity="1" />
            <stop offset="1" stopColor="#475569" stopOpacity="1" />
          </linearGradient>
          <radialGradient id="wh1g">
            <stop offset="0" stopColor="#C98243" stopOpacity="0.4" />
            <stop offset="1" stopColor="#C98243" stopOpacity="0" />
          </radialGradient>
        </defs>
        <rect className="wh-c-fill-stage wh-c-stroke-stageLine" x="20" y="24" width="360" height="200" rx="40" strokeWidth="2" />
        <circle className="wh-c-fill-backdrop" cx="200" cy="112" r="88" opacity="0.55" />
        <g transform="translate(0 0)">
          <g className="wh-a-spin-slow">
            <path d="M200 92 L339.2 77.4 L339.2 106.6 Z" fill="#FBF2E9" opacity="0.08" />
            <path d="M200 92 L327.9 148.9 L313.3 174.3 Z" fill="#FBF2E9" opacity="0.08" />
            <path d="M200 92 L282.3 205.3 L256.9 219.9 Z" fill="#FBF2E9" opacity="0.08" />
            <path d="M200 92 L214.6 231.2 L185.4 231.2 Z" fill="#FBF2E9" opacity="0.08" />
            <path d="M200 92 L143.1 219.9 L117.7 205.3 Z" fill="#FBF2E9" opacity="0.08" />
            <path d="M200 92 L86.7 174.3 L72.1 148.9 Z" fill="#FBF2E9" opacity="0.08" />
            <path d="M200 92 L60.8 106.6 L60.8 77.4 Z" fill="#FBF2E9" opacity="0.08" />
            <path d="M200 92 L72.1 35.1 L86.7 9.7 Z" fill="#FBF2E9" opacity="0.08" />
            <path d="M200 92 L117.7 -21.3 L143.1 -35.9 Z" fill="#FBF2E9" opacity="0.08" />
            <path d="M200 92 L185.4 -47.2 L214.6 -47.2 Z" fill="#FBF2E9" opacity="0.08" />
            <path d="M200 92 L256.9 -35.9 L282.3 -21.3 Z" fill="#FBF2E9" opacity="0.08" />
            <path d="M200 92 L313.3 9.7 L327.9 35.1 Z" fill="#FBF2E9" opacity="0.08" />
          </g>
        </g>
        <circle cx="200" cy="92" r="70" fill="url(#wh1g)" />
        <path d="M30 40 c20 10 10 24 30 30 s16 20 34 22" stroke="#4776C7" strokeWidth="4" fill="none" strokeLinecap="round" opacity="0.8" />
        <path d="M370 36 c-20 10 -10 24 -30 30 s-16 20 -34 24" stroke="#259B91" strokeWidth="4" fill="none" strokeLinecap="round" opacity="0.8" />
        <g transform="translate(96 54) rotate(20)">
          <rect className="wh-a-fall" x="-5" y="-2.5" width="10" height="5" rx="1.5" fill="#4776C7" />
        </g>
        <g transform="translate(140 42) rotate(-30)">
          <circle className="wh-a-fall wh-d2" r="3.5" fill="#259B91" />
        </g>
        <g transform="translate(250 40) rotate(40)">
          <rect className="wh-a-fall wh-d1" x="-5" y="-2.5" width="10" height="5" rx="1.5" fill="#8870BD" />
        </g>
        <g transform="translate(300 52) rotate(-15)">
          <circle className="wh-a-fall wh-d3" r="3.5" fill="#C98243" />
        </g>
        <g transform="translate(176 36) rotate(60)">
          <rect className="wh-a-fall wh-d4" x="-5" y="-2.5" width="10" height="5" rx="1.5" fill="#398A68" />
        </g>
        <g transform="translate(336 64) rotate(25)">
          <rect className="wh-a-fall wh-d5" x="-5" y="-2.5" width="10" height="5" rx="1.5" fill="#259B91" />
        </g>
        <g transform="translate(70 80) rotate(-40)">
          <circle className="wh-a-fall wh-d3" r="3.5" fill="#C98243" />
        </g>
        <g transform="translate(222 30) rotate(10)">
          <circle className="wh-a-fall wh-d2" r="3.5" fill="#4776C7" />
        </g>
        <g transform="translate(350 96) rotate(45)">
          <rect className="wh-a-fall wh-d1" x="-5" y="-2.5" width="10" height="5" rx="1.5" fill="#8870BD" />
        </g>
        <ellipse className="wh-c-fill-shadow" cx="200" cy="206" rx="134" ry="6" opacity="0.7" />
        <rect x="150" y="146" width="100" height="56" rx="10" fill="url(#wh1pod)" />
        <rect x="72" y="166" width="78" height="36" rx="10" fill="#64748B" />
        <rect x="250" y="174" width="78" height="28" rx="10" fill="#64748B" />
        <rect x="150" y="146" width="100" height="8" rx="4" fill="#FFFFFF" opacity="0.15" />
        <path d="M 196.2 172.3 L 201.2 168.7 V 186.0" fill="none" stroke="#FFFFFF" strokeWidth="3.4" strokeLinecap="round" strokeLinejoin="round" />
        <path d="M 107.4 182.1 C 107.8 178.7 114.6 178.7 114.6 182.6 C 114.6 185.5 107.0 188.4 107.0 192.0 H 115.1" fill="none" stroke="#FFFFFF" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />
        <path d="M 285.8 185.8 C 288.2 183.8 292.5 184.2 292.2 187.0 C 291.9 189.3 289.3 189.8 288.4 189.9 C 292.8 189.9 293.0 193.4 291.6 195.0 C 290.0 196.6 286.8 196.3 285.5 194.7" fill="none" stroke="#FFFFFF" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
        <g className="wh-a-float">
          <path d="M168 70 h-16 a14 14 0 0 0 14 26" stroke="#C98243" strokeWidth="8" fill="none" strokeLinecap="round" />
          <path d="M232 70 h16 a14 14 0 0 1 -14 26" stroke="#C98243" strokeWidth="8" fill="none" strokeLinecap="round" />
          <path d="M164 58 H236 V82 C236 110 220 124 200 124 C180 124 164 110 164 82 Z" fill="url(#wh1cup)" />
          <rect x="172" y="64" width="7" height="34" rx="3.5" fill="#FFFFFF" opacity="0.45" />
          <path d="M192 124 h16 l4 14 h-24 z" fill="#C98243" />
          <rect x="178" y="136" width="44" height="12" rx="4" fill="#475569" />
          <rect x="190" y="139" width="20" height="6" rx="2" fill="#FBF2E9" />
          <path d="M181.1 90.0 q4.5 -5.4 9.0 0" stroke="#0F172A" strokeWidth="2.9" fill="none" strokeLinecap="round" />
          <path d="M209.9 90.0 q4.5 -5.4 9.0 0" stroke="#0F172A" strokeWidth="2.9" fill="none" strokeLinecap="round" />
          <path d="M192.8 99.0 q7.2 8.1 14.4 0" stroke="#0F172A" strokeWidth="2.9" fill="none" strokeLinecap="round" />
          <ellipse cx="177.5" cy="98.1" rx="5.4" ry="3.6" fill="#C98243" opacity="0.38" />
          <ellipse cx="222.5" cy="98.1" rx="5.4" ry="3.6" fill="#C98243" opacity="0.38" />
        </g>
        <g className="wh-a-bounce">
          <path d="M99 140 l-12 -22 M123 140 l12 -22" stroke="#259B91" strokeWidth="7" strokeLinecap="round" />
          <path d="M91 164 C91 128 131 128 131 164 Z" fill="#259B91" />
          <ellipse cx="103" cy="138" rx="4" ry="9" fill="#FFFFFF" opacity="0.25" />
          <path d="M99.5 144.0 q2.8 -3.3 5.5 0" stroke="#0F172A" strokeWidth="1.8" fill="none" strokeLinecap="round" />
          <path d="M117.0 144.0 q2.8 -3.3 5.5 0" stroke="#0F172A" strokeWidth="1.8" fill="none" strokeLinecap="round" />
          <path d="M106.6 149.5 q4.4 5.0 8.8 0" stroke="#0F172A" strokeWidth="1.8" fill="none" strokeLinecap="round" />
          <ellipse cx="97.2" cy="148.9" rx="3.3" ry="2.2" fill="#C98243" opacity="0.38" />
          <ellipse cx="124.8" cy="148.9" rx="3.3" ry="2.2" fill="#C98243" opacity="0.38" />
        </g>
        <g className="wh-a-bounce wh-d2">
          <path d="M277 148 l-12 -22 M301 148 l12 -22" stroke="#8870BD" strokeWidth="7" strokeLinecap="round" />
          <path d="M269 172 C269 136 309 136 309 172 Z" fill="#8870BD" />
          <ellipse cx="281" cy="146" rx="4" ry="9" fill="#FFFFFF" opacity="0.25" />
          <path d="M277.4 152.0 q2.8 -3.3 5.5 0" stroke="#0F172A" strokeWidth="1.8" fill="none" strokeLinecap="round" />
          <path d="M295.1 152.0 q2.8 -3.3 5.5 0" stroke="#0F172A" strokeWidth="1.8" fill="none" strokeLinecap="round" />
          <path d="M284.6 157.5 q4.4 5.0 8.8 0" stroke="#0F172A" strokeWidth="1.8" fill="none" strokeLinecap="round" />
          <ellipse cx="275.2" cy="156.9" rx="3.3" ry="2.2" fill="#C98243" opacity="0.38" />
          <ellipse cx="302.8" cy="156.9" rx="3.3" ry="2.2" fill="#C98243" opacity="0.38" />
        </g>
        <g transform="translate(132 100)">
          <path className="wh-a-twinkle wh-d2 wh-c-fill-spark" d="M0 -8 Q1.8 -1.8 8 0 Q1.8 1.8 0 8 Q-1.8 1.8 -8 0 Q-1.8 -1.8 0 -8 Z" />
        </g>
        <g transform="translate(270 90)">
          <path className="wh-a-twinkle wh-c-fill-spark" d="M0 -10 Q2.2 -2.2 10 0 Q2.2 2.2 0 10 Q-2.2 2.2 -10 0 Q-2.2 -2.2 0 -10 Z" />
        </g>
      </g>
    </>
  ),
  iron: (
    <>
      <defs>
        <clipPath id="wh2stage">
          <rect x="20" y="24" width="360" height="200" rx="40" />
        </clipPath>
      </defs>
      <g clipPath="url(#wh2stage)">
        <defs>
          <linearGradient id="wh2bar" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#E2E8F0" stopOpacity="1" />
            <stop offset="1" stopColor="#94A3B8" stopOpacity="1" />
          </linearGradient>
          <linearGradient id="wh2pl" x1="0" y1="0" x2="1" y2="0">
            <stop offset="0" stopColor="#8870BD" stopOpacity="1" />
            <stop offset="1" stopColor="#986DB4" stopOpacity="1" />
          </linearGradient>
          <linearGradient id="wh2kb" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#64748B" stopOpacity="1" />
            <stop offset="1" stopColor="#334155" stopOpacity="1" />
          </linearGradient>
          <linearGradient id="wh2bt" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#259B91" stopOpacity="1" />
            <stop offset="1" stopColor="#398A68" stopOpacity="1" />
          </linearGradient>
        </defs>
        <rect className="wh-c-fill-stage wh-c-stroke-stageLine" x="20" y="24" width="360" height="200" rx="40" strokeWidth="2" />
        <circle className="wh-c-fill-backdrop" cx="200" cy="104" r="84" opacity="0.55" />
        <rect className="wh-c-fill-shelf" x="40" y="206" width="320" height="12" rx="6" />
        <g transform="translate(172 40)">
          <path className="wh-a-drop" d="M0 -10 C6 -2 8 2 8 6 a8 8 0 0 1 -16 0 c0 -4 2 -8 8 -16 z" fill="#259B91" />
        </g>
        <g transform="translate(228 36)">
          <path className="wh-a-drop wh-d2" d="M0 -10 C6 -2 8 2 8 6 a8 8 0 0 1 -16 0 c0 -4 2 -8 8 -16 z" fill="#259B91" />
        </g>
        <g transform="translate(200 50)">
          <path className="wh-a-drop wh-d4" d="M0 -10 C6 -2 8 2 8 6 a8 8 0 0 1 -16 0 c0 -4 2 -8 8 -16 z" fill="#259B91" />
        </g>
        <ellipse className="wh-c-fill-shadow" cx="200" cy="208" rx="120" ry="6" opacity="0.7" />
        <g transform="translate(200 184)">
          <g className="wh-a-pulse">
            <path d="M0 -26 c12 12 16 18 16 28 a16 16 0 0 1 -32 0 c0 -7 4 -12 9 -16 c0 7 3 9 7 9 c-2 -9 0 -14 0 -21 z" fill="#C98243" />
            <path d="M0 -6 c5 5 7 8 7 12 a7 7 0 0 1 -14 0 c0 -4 3 -7 7 -12 z" fill="#FBF2E9" />
          </g>
        </g>
        <g className="wh-a-lift">
          <rect x="74" y="95" width="252" height="10" rx="5" fill="url(#wh2bar)" />
          <rect x="96" y="56.0" width="24" height="88" rx="12.0" fill="url(#wh2pl)" />
          <rect x="100" y="66.0" width="5" height="68" rx="2.5" fill="#FFFFFF" opacity="0.3" />
          <rect x="122" y="70.0" width="16" height="60" rx="8.0" fill="#4776C7" />
          <rect x="126" y="80.0" width="5" height="40" rx="2.5" fill="#FFFFFF" opacity="0.3" />
          <rect x="262" y="70.0" width="16" height="60" rx="8.0" fill="#4776C7" />
          <rect x="266" y="80.0" width="5" height="40" rx="2.5" fill="#FFFFFF" opacity="0.3" />
          <rect x="280" y="56.0" width="24" height="88" rx="12.0" fill="url(#wh2pl)" />
          <rect x="284" y="66.0" width="5" height="68" rx="2.5" fill="#FFFFFF" opacity="0.3" />
          <rect x="140" y="90" width="8" height="20" rx="2" fill="#94A3B8" />
          <rect x="252" y="90" width="8" height="20" rx="2" fill="#94A3B8" />
        </g>
        <g className="wh-a-float wh-d2">
          <path d="M58 180 v-14 a20 20 0 0 1 40 0 v14" stroke="#64748B" strokeWidth="10" fill="none" />
          <circle cx="78" cy="182" r="27" fill="url(#wh2kb)" />
          <ellipse cx="67" cy="171" rx="5" ry="10" fill="#FFFFFF" opacity="0.18" />
          <ellipse cx="66.8" cy="182.0" rx="2.8" ry="3.5" fill="#0F172A" />
          <ellipse cx="89.2" cy="182.0" rx="2.8" ry="3.5" fill="#0F172A" />
          <circle cx="67.8" cy="180.6" r="1.0" fill="#FFFFFF" />
          <circle cx="90.2" cy="180.6" r="1.0" fill="#FFFFFF" />
          <path d="M72.4 189.0 q5.6 6.3 11.2 0" stroke="#0F172A" strokeWidth="2.2" fill="none" strokeLinecap="round" />
          <ellipse cx="60.5" cy="188.3" rx="4.2" ry="2.8" fill="#C98243" opacity="0.38" />
          <ellipse cx="95.5" cy="188.3" rx="4.2" ry="2.8" fill="#C98243" opacity="0.38" />
          <g transform="translate(100 152)">
            <path className="wh-a-drop wh-d1" d="M0 -8 C5 -2 6 1 6 4 a6 6 0 0 1 -12 0 c0 -3 2 -6 6 -12 z" fill="#259B91" />
          </g>
        </g>
        <g className="wh-a-float wh-d4">
          <rect x="318" y="134" width="36" height="68" rx="11" fill="url(#wh2bt)" />
          <rect x="325" y="120" width="22" height="16" rx="4" fill="#475569" />
          <rect x="329" y="112" width="14" height="10" rx="3" fill="#64748B" />
          <rect x="323" y="156" width="26" height="22" rx="6" fill="#FFFFFF" opacity="0.85" />
          <path d="M328 168 l4 -6 l4 6 l4 -6" stroke="#259B91" strokeWidth="2.5" fill="none" strokeLinecap="round" strokeLinejoin="round" />
          <rect x="322" y="140" width="5" height="54" rx="2.5" fill="#FFFFFF" opacity="0.25" />
        </g>
        <g className="wh-a-float wh-d3">
          <rect x="236" y="194" width="44" height="6" rx="3" fill="#CBD5E1" />
          <rect x="230" y="184" width="10" height="26" rx="4" fill="#C98243" />
          <rect x="276" y="184" width="10" height="26" rx="4" fill="#C98243" />
        </g>
        <g transform="translate(344 62)">
          <path className="wh-a-twinkle wh-d3 wh-c-fill-spark" d="M0 -9 Q2.0 -2.0 9 0 Q2.0 2.0 0 9 Q-2.0 2.0 -9 0 Q-2.0 -2.0 0 -9 Z" />
        </g>
        <g transform="translate(60 64)">
          <path className="wh-a-twinkle wh-d1 wh-c-fill-spark" d="M0 -8 Q1.8 -1.8 8 0 Q1.8 1.8 0 8 Q-1.8 1.8 -8 0 Q-1.8 -1.8 0 -8 Z" />
        </g>
        <circle className="wh-a-twinkle wh-c-fill-spark" cx="280" cy="40" r="3" />
      </g>
    </>
  ),
  revenue: (
    <>
      <defs>
        <clipPath id="wh3stage">
          <rect x="20" y="24" width="360" height="200" rx="40" />
        </clipPath>
      </defs>
      <g clipPath="url(#wh3stage)">
        <defs>
          <linearGradient id="wh3pb" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#FFFFFF" stopOpacity="1" />
            <stop offset="1" stopColor="#E2E8F0" stopOpacity="1" />
          </linearGradient>
          <linearGradient id="wh3wing" x1="0" y1="0" x2="1" y2="0">
            <stop offset="0" stopColor="#4776C7" stopOpacity="1" />
            <stop offset="1" stopColor="#8870BD" stopOpacity="1" />
          </linearGradient>
          <linearGradient id="wh3area" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#4776C7" stopOpacity="0.35" />
            <stop offset="1" stopColor="#4776C7" stopOpacity="0" />
          </linearGradient>
          <linearGradient id="wh3coin" x1="0" y1="0" x2="1" y2="0">
            <stop offset="0" stopColor="#C98243" stopOpacity="1" />
            <stop offset="1" stopColor="#FBF2E9" stopOpacity="1" />
          </linearGradient>
        </defs>
        <rect className="wh-c-fill-stage wh-c-stroke-stageLine" x="20" y="24" width="360" height="200" rx="40" strokeWidth="2" />
        <circle className="wh-c-fill-backdrop" cx="290" cy="110" r="70" opacity="0.55" />
        <g transform="translate(258 160) scale(1)">
          <g className="wh-a-fly wh-d3">
            <path className="wh-c-fill-cloud" d="M-26 8 a12 12 0 0 1 4 -22 a16 16 0 0 1 30 -4 a12 12 0 0 1 18 18 a8 8 0 0 1 0 8 z" />
          </g>
        </g>
        <g transform="translate(352 52) scale(0.7)">
          <g className="wh-a-fly">
            <path className="wh-c-fill-cloud" d="M-26 8 a12 12 0 0 1 4 -22 a16 16 0 0 1 30 -4 a12 12 0 0 1 18 18 a8 8 0 0 1 0 8 z" />
          </g>
        </g>
        <rect className="wh-c-fill-shelf" x="40" y="204" width="320" height="12" rx="6" />
        <ellipse className="wh-c-fill-shadow" cx="300" cy="205" rx="40" ry="5" opacity="0.7" />
        <g className="wh-a-float wh-d1">
          <rect x="50" y="64" width="164" height="128" rx="16" fill="#FFFFFF" />
          <rect className="wh-c-stroke-outline" x="50" y="64" width="164" height="128" rx="16" fill="none" strokeWidth="2" />
          <circle cx="68" cy="80" r="4" fill="#C98243" />
          <circle cx="81" cy="80" r="4" fill="#259B91" />
          <circle cx="94" cy="80" r="4" fill="#4776C7" />
          <path d="M64 160 L96 140 L124 148 L156 118 L196 100 V176 H64 Z" fill="url(#wh3area)" />
          <path d="M64 160 L96 140 L124 148 L156 118 L196 100" stroke="#4776C7" strokeWidth="4" fill="none" strokeLinecap="round" strokeLinejoin="round" />
          <circle cx="196" cy="100" r="6" fill="#FFFFFF" stroke="#4776C7" strokeWidth="3" />
          <rect className="wh-a-grow" x="150" y="158" width="12" height="18" rx="3" fill="#259B91" />
          <rect className="wh-a-grow wh-d1" x="166" y="148" width="12" height="28" rx="3" fill="#398A68" />
          <rect className="wh-a-grow wh-d2" x="182" y="136" width="12" height="40" rx="3" fill="#8870BD" />
          <rect x="64" y="96" width="50" height="6" rx="3" fill="#E2E8F0" />
        </g>
        <path className="wh-a-dash" d="M214 120 C236 104 252 92 270 86" stroke="#94A3B8" strokeWidth="3" fill="none" strokeLinecap="round" />
        <g transform="translate(306 78) rotate(-14)">
          <g className="wh-a-fly">
            <path d="M-6 2 L-26 34 H-10 L18 2 Z" fill="url(#wh3wing)" />
            <path d="M-50 -8 L-62 -30 H-48 L-30 -8 Z" fill="url(#wh3wing)" />
            <rect x="-56" y="-11" width="102" height="22" rx="11" fill="url(#wh3pb)" />
            <path d="M42 -11 q18 11 0 22 z" fill="#E2E8F0" />
            <circle cx="-20" cy="-3" r="3" fill="#4776C7" />
            <circle cx="-8" cy="-3" r="3" fill="#4776C7" />
            <circle cx="4" cy="-3" r="3" fill="#4776C7" />
            <circle cx="16" cy="-3" r="3" fill="#4776C7" />
            <rect x="-46" y="-8" width="70" height="4" rx="2" fill="#FFFFFF" opacity="0.8" />
            <path d="M-6 -5 L-20 -24 H-9 L8 -5 Z" fill="#EDF3FC" />
          </g>
        </g>
        <g className="wh-a-float wh-d2">
          <ellipse cx="300" cy="198" rx="28" ry="9" fill="#C98243" />
          <ellipse cx="300" cy="195" rx="28" ry="8.5" fill="url(#wh3coin)" />
          <ellipse cx="300" cy="186" rx="28" ry="9" fill="#C98243" />
          <ellipse cx="300" cy="183" rx="28" ry="8.5" fill="url(#wh3coin)" />
          <ellipse cx="300" cy="174" rx="28" ry="9" fill="#C98243" />
          <ellipse cx="300" cy="171" rx="28" ry="8.5" fill="url(#wh3coin)" />
          <ellipse cx="300" cy="162" rx="28" ry="9" fill="#C98243" />
          <ellipse cx="300" cy="159" rx="28" ry="8.5" fill="url(#wh3coin)" />
          <ellipse cx="300" cy="159" rx="14" ry="3.5" fill="none" stroke="#C98243" strokeWidth="2" />
        </g>
        <g transform="translate(352 140)">
          <g className="wh-a-bounce wh-d1">
            <circle r="16" fill="url(#wh3coin)" />
            <circle r="16" fill="none" stroke="#C98243" strokeWidth="3" />
            <path d="M-5 0 h10 M0 -6 v12" stroke="#C98243" strokeWidth="3" strokeLinecap="round" />
          </g>
        </g>
        <g transform="translate(240 56)">
          <path className="wh-a-twinkle wh-c-fill-spark" d="M0 -8 Q1.8 -1.8 8 0 Q1.8 1.8 0 8 Q-1.8 1.8 -8 0 Q-1.8 -1.8 0 -8 Z" />
        </g>
        <g transform="translate(232 180)">
          <path className="wh-a-twinkle wh-d2 wh-c-fill-spark" d="M0 -6 Q1.3 -1.3 6 0 Q1.3 1.3 0 6 Q-1.3 1.3 -6 0 Q-1.3 -1.3 0 -6 Z" />
        </g>
      </g>
    </>
  ),
  smart: (
    <>
      <defs>
        <clipPath id="wh4stage">
          <rect x="20" y="24" width="360" height="200" rx="40" />
        </clipPath>
      </defs>
      <g clipPath="url(#wh4stage)">
        <defs>
          <linearGradient id="wh4gl" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#FFFFFF" stopOpacity="1" />
            <stop offset="1" stopColor="#FBF2E9" stopOpacity="1" />
          </linearGradient>
          <radialGradient id="wh4glow">
            <stop offset="0" stopColor="#C98243" stopOpacity="0.5" />
            <stop offset="1" stopColor="#C98243" stopOpacity="0" />
          </radialGradient>
          <linearGradient id="wh4gear" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#CBD5E1" stopOpacity="1" />
            <stop offset="1" stopColor="#64748B" stopOpacity="1" />
          </linearGradient>
          <linearGradient id="wh4t" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#8870BD" stopOpacity="1" />
            <stop offset="1" stopColor="#986DB4" stopOpacity="1" />
          </linearGradient>
        </defs>
        <rect className="wh-c-fill-stage wh-c-stroke-stageLine" x="20" y="24" width="360" height="200" rx="40" strokeWidth="2" />
        <rect className="wh-c-fill-shelf" x="40" y="204" width="320" height="12" rx="6" />
        <ellipse className="wh-c-fill-shadow" cx="200" cy="205" rx="50" ry="5" opacity="0.7" />
        <g className="wh-a-spin">
          <path d="M125.8 151.9 L125.8 160.1 L118.7 161.2 L116.7 167.5 L121.7 172.5 L116.9 179.2 L110.5 175.9 L105.2 179.8 L106.3 186.8 L98.5 189.4 L95.3 183.0 L88.7 183.0 L85.5 189.4 L77.7 186.8 L78.8 179.8 L73.5 175.9 L67.1 179.2 L62.3 172.5 L67.3 167.5 L65.3 161.2 L58.2 160.1 L58.2 151.9 L65.3 150.8 L67.3 144.5 L62.3 139.5 L67.1 132.8 L73.5 136.1 L78.8 132.2 L77.7 125.2 L85.5 122.6 L88.7 129.0 L95.3 129.0 L98.5 122.6 L106.3 125.2 L105.2 132.2 L110.5 136.1 L116.9 132.8 L121.7 139.5 L116.7 144.5 L118.7 150.8 Z" fill="url(#wh4gear)" />
          <circle cx="92" cy="156" r="18.7" fill="#FFFFFF" opacity="0.15" />
          <circle className="wh-c-fill-stage" cx="92" cy="156" r="9.5" />
        </g>
        <g className="wh-a-spin-r">
          <path d="M147.8 101.0 L147.8 107.0 L143.5 107.8 L141.7 112.3 L144.1 115.9 L139.9 120.1 L136.3 117.7 L131.8 119.5 L131.0 123.8 L125.0 123.8 L124.2 119.5 L119.7 117.7 L116.1 120.1 L111.9 115.9 L114.3 112.3 L112.5 107.8 L108.2 107.0 L108.2 101.0 L112.5 100.2 L114.3 95.7 L111.9 92.1 L116.1 87.9 L119.7 90.3 L124.2 88.5 L125.0 84.2 L131.0 84.2 L131.8 88.5 L136.3 90.3 L139.9 87.9 L144.1 92.1 L141.7 95.7 L143.5 100.2 Z" fill="#4776C7" />
          <circle cx="128" cy="104" r="11.0" fill="#FFFFFF" opacity="0.15" />
          <circle className="wh-c-fill-stage" cx="128" cy="104" r="5.6" />
        </g>
        <circle cx="200" cy="92" r="84" fill="url(#wh4glow)" />
        <g className="wh-a-float">
          <g className="wh-a-pulse">
            <path d="M141.7 70.8 L128.6 66.0" stroke="#C98243" strokeWidth="6" strokeLinecap="round" />
            <path d="M164.4 41.2 L156.4 29.7" stroke="#C98243" strokeWidth="6" strokeLinecap="round" />
            <path d="M200.0 30.0 L200.0 16.0" stroke="#C98243" strokeWidth="6" strokeLinecap="round" />
            <path d="M235.6 41.2 L243.6 29.7" stroke="#C98243" strokeWidth="6" strokeLinecap="round" />
            <path d="M258.3 70.8 L271.4 66.0" stroke="#C98243" strokeWidth="6" strokeLinecap="round" />
          </g>
          <path d="M200 40 a52 52 0 0 1 30 94 c-4 3 -6 8 -6 12 v4 h-48 v-4 c0 -4 -2 -9 -6 -12 a52 52 0 0 1 30 -94 z" fill="url(#wh4gl)" stroke="#C98243" strokeWidth="4" />
          <path d="M168 70 a36 36 0 0 1 22 -20" stroke="#FFFFFF" strokeWidth="7" fill="none" strokeLinecap="round" opacity="0.9" />
          <ellipse cx="184.8" cy="96.0" rx="3.8" ry="4.8" fill="#0F172A" />
          <ellipse cx="215.2" cy="96.0" rx="3.8" ry="4.8" fill="#0F172A" />
          <circle cx="186.2" cy="94.1" r="1.3" fill="#FFFFFF" />
          <circle cx="216.6" cy="94.1" r="1.3" fill="#FFFFFF" />
          <path d="M192.4 105.5 q7.6 8.5 15.2 0" stroke="#0F172A" strokeWidth="3.0" fill="none" strokeLinecap="round" />
          <ellipse cx="176.2" cy="104.5" rx="5.7" ry="3.8" fill="#C98243" opacity="0.38" />
          <ellipse cx="223.8" cy="104.5" rx="5.7" ry="3.8" fill="#C98243" opacity="0.38" />
          <rect x="176" y="150" width="48" height="10" rx="4" fill="#64748B" />
          <rect x="178" y="162" width="44" height="10" rx="4" fill="#475569" />
          <rect x="186" y="174" width="28" height="9" rx="4" fill="#64748B" />
        </g>
        <g className="wh-a-float wh-d2">
          <circle cx="306" cy="148" r="38" fill="url(#wh4t)" />
          <circle cx="306" cy="148" r="27" fill="#FFFFFF" />
          <circle cx="306" cy="148" r="16" fill="url(#wh4t)" />
          <circle cx="306" cy="148" r="6" fill="#FFFFFF" />
        </g>
        <g className="wh-a-hit">
          <path d="M350 104 L308 146" stroke="#CBD5E1" strokeWidth="5" strokeLinecap="round" />
          <path d="M350 104 l2 -14 l8 6 M350 104 l14 -2 l-6 8" stroke="#259B91" strokeWidth="4" fill="none" strokeLinecap="round" strokeLinejoin="round" />
        </g>
        <g transform="translate(262 44)">
          <path className="wh-a-twinkle wh-d2 wh-c-fill-spark" d="M0 -9 Q2.0 -2.0 9 0 Q2.0 2.0 0 9 Q-2.0 2.0 -9 0 Q-2.0 -2.0 0 -9 Z" />
        </g>
        <g transform="translate(60 70)">
          <path className="wh-a-twinkle wh-c-fill-spark" d="M0 -8 Q1.8 -1.8 8 0 Q1.8 1.8 0 8 Q-1.8 1.8 -8 0 Q-1.8 -1.8 0 -8 Z" />
        </g>
        <circle className="wh-a-twinkle wh-d3 wh-c-fill-spark" cx="340" cy="60" r="3" />
      </g>
    </>
  ),
  home: (
    <>
      <defs>
        <clipPath id="wh5stage">
          <rect x="20" y="24" width="360" height="200" rx="40" />
        </clipPath>
      </defs>
      <g clipPath="url(#wh5stage)">
        <defs>
          <linearGradient id="wh5roof" x1="0" y1="0" x2="1" y2="0">
            <stop offset="0" stopColor="#4776C7" stopOpacity="1" />
            <stop offset="1" stopColor="#8870BD" stopOpacity="1" />
          </linearGradient>
          <linearGradient id="wh5wall" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#FFFFFF" stopOpacity="1" />
            <stop offset="1" stopColor="#F1F5F9" stopOpacity="1" />
          </linearGradient>
          <radialGradient id="wh5win">
            <stop offset="0" stopColor="#C98243" stopOpacity="0.6" />
            <stop offset="1" stopColor="#C98243" stopOpacity="0" />
          </radialGradient>
          <linearGradient id="wh5bk" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#4776C7" stopOpacity="1" />
            <stop offset="1" stopColor="#8870BD" stopOpacity="1" />
          </linearGradient>
        </defs>
        <rect className="wh-c-fill-stage wh-c-stroke-stageLine" x="20" y="24" width="360" height="200" rx="40" strokeWidth="2" />
        <circle className="wh-c-fill-backdrop" cx="200" cy="120" r="90" opacity="0.55" />
        <rect className="wh-c-fill-shelf" x="40" y="204" width="320" height="12" rx="6" />
        <ellipse className="wh-c-fill-shadow" cx="200" cy="206" rx="100" ry="6" opacity="0.7" />
        <g className="wh-a-float">
          <rect x="234" y="50" width="16" height="34" rx="3" fill="#64748B" />
          <rect x="140" y="96" width="120" height="104" rx="8" fill="url(#wh5wall)" />
          <rect className="wh-c-stroke-outline" x="140" y="96" width="120" height="104" rx="8" fill="none" strokeWidth="2" />
          <path d="M124 104 L200 46 L276 104" stroke="url(#wh5roof)" strokeWidth="16" fill="url(#wh5roof)" strokeLinejoin="round" strokeLinecap="round" />
          <path d="M150 98 L200 60" stroke="#FFFFFF" strokeWidth="4" strokeLinecap="round" opacity="0.35" />
          <circle cx="165" cy="131" r="20" fill="url(#wh5win)" />
          <rect x="152" y="118" width="26" height="26" rx="5" fill="#FBF2E9" stroke="#C98243" strokeWidth="2.5" />
          <path d="M165 118 v26 M152 131 h26" stroke="#C98243" strokeWidth="2" />
          <circle cx="235" cy="131" r="20" fill="url(#wh5win)" />
          <rect x="222" y="118" width="26" height="26" rx="5" fill="#FBF2E9" stroke="#C98243" strokeWidth="2.5" />
          <path d="M235 118 v26 M222 131 h26" stroke="#C98243" strokeWidth="2" />
          <path d="M184 200 V166 a16 16 0 0 1 32 0 V200 Z" fill="#259B91" />
          <circle cx="208" cy="182" r="2.8" fill="#FFFFFF" />
          <circle cx="200" cy="166" r="5" fill="#EAF7F5" />
        </g>
        <g transform="translate(166 38)">
          <g className="wh-a-bounce wh-d2">
            <path d="M0 8 C-12 0 -12 -10 -5 -11 C-2 -11 0 -9 0 -7 C0 -9 2 -11 5 -11 C12 -10 12 0 0 8 Z" fill="#8870BD" />
          </g>
        </g>
        <circle cx="130" cy="192" r="14" fill="#398A68" />
        <circle cx="146" cy="188" r="16" fill="#398A68" />
        <circle cx="140" cy="182" r="6" fill="#EDF6F0" opacity="0.5" />
        <circle cx="262" cy="190" r="15" fill="#398A68" />
        <circle cx="276" cy="194" r="11" fill="#398A68" />
        <g transform="translate(76 84)">
          <g className="wh-a-sweep">
            <path d="M0 0 L22 100" stroke="#C98243" strokeWidth="7" strokeLinecap="round" />
            <path d="M6 96 L38 92 L48 122 L4 128 Z" fill="#398A68" />
            <path d="M6 96 L38 92 L40 100 L8 104 Z" fill="#475569" />
            <path d="M14 106 L12 126 M24 104 L25 125 M34 102 L38 122" stroke="#EDF6F0" strokeWidth="2" />
          </g>
        </g>
        <circle className="wh-a-steam" cx="318" cy="150" r="6" fill="#FFFFFF" opacity="0.85" />
        <circle className="wh-a-steam wh-d2" cx="332" cy="140" r="4" fill="#FFFFFF" opacity="0.85" />
        <circle className="wh-a-steam wh-d3" cx="306" cy="136" r="5" fill="#FFFFFF" opacity="0.85" />
        <circle className="wh-a-steam wh-d4" cx="324" cy="126" r="3" fill="#FFFFFF" opacity="0.85" />
        <g className="wh-a-float wh-d3">
          <path d="M296 160 H346 L340 204 H302 Z" fill="url(#wh5bk)" />
          <rect x="292" y="156" width="58" height="9" rx="4.5" fill="#4776C7" />
          <rect x="300" y="166" width="5" height="32" rx="2.5" fill="#FFFFFF" opacity="0.3" />
          <path d="M298 158 C300 128 342 128 344 158" stroke="#94A3B8" strokeWidth="4" fill="none" />
        </g>
        <g transform="translate(112 56)">
          <path className="wh-a-twinkle wh-c-fill-spark" d="M0 -9 Q2.0 -2.0 9 0 Q2.0 2.0 0 9 Q-2.0 2.0 -9 0 Q-2.0 -2.0 0 -9 Z" />
        </g>
        <g transform="translate(298 70)">
          <path className="wh-a-twinkle wh-d2 wh-c-fill-spark" d="M0 -8 Q1.8 -1.8 8 0 Q1.8 1.8 0 8 Q-1.8 1.8 -8 0 Q-1.8 -1.8 0 -8 Z" />
        </g>
        <g transform="translate(168 40)">
          <path className="wh-a-twinkle wh-d4 wh-c-fill-spark" d="M0 -6 Q1.3 -1.3 6 0 Q1.3 1.3 0 6 Q-1.3 1.3 -6 0 Q-1.3 -1.3 0 -6 Z" />
        </g>
      </g>
    </>
  ),
  istighfar: (
    <>
      <defs>
        <clipPath id="wh6stage">
          <rect x="20" y="24" width="360" height="200" rx="40" />
        </clipPath>
      </defs>
      <g clipPath="url(#wh6stage)">
        <defs>
          <linearGradient id="wh6moon" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#FBF2E9" stopOpacity="1" />
            <stop offset="1" stopColor="#C98243" stopOpacity="1" />
          </linearGradient>
          <radialGradient id="wh6glow">
            <stop offset="0" stopColor="#C98243" stopOpacity="0.28" />
            <stop offset="1" stopColor="#C98243" stopOpacity="0" />
          </radialGradient>
          <linearGradient id="wh6lan" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#C98243" stopOpacity="1" />
            <stop offset="1" stopColor="#FBF2E9" stopOpacity="1" />
          </linearGradient>
          <linearGradient id="wh6bead" x1="0" y1="0" x2="1" y2="0">
            <stop offset="0" stopColor="#8870BD" stopOpacity="1" />
            <stop offset="1" stopColor="#986DB4" stopOpacity="1" />
          </linearGradient>
        </defs>
        <rect className="wh-c-fill-stage wh-c-stroke-stageLine" x="20" y="24" width="360" height="200" rx="40" strokeWidth="2" />
        <g transform="translate(84 58)">
          <path className="wh-a-twinkle wh-c-fill-spark" d="M0 -10 Q2.2 -2.2 10 0 Q2.2 2.2 0 10 Q-2.2 2.2 -10 0 Q-2.2 -2.2 0 -10 Z" />
        </g>
        <g transform="translate(130 172)">
          <path className="wh-a-twinkle wh-d2 wh-c-fill-spark" d="M0 -7 Q1.5 -1.5 7 0 Q1.5 1.5 0 7 Q-1.5 1.5 -7 0 Q-1.5 -1.5 0 -7 Z" />
        </g>
        <g transform="translate(236 46)">
          <path className="wh-a-twinkle wh-d1 wh-c-fill-spark" d="M0 -8 Q1.8 -1.8 8 0 Q1.8 1.8 0 8 Q-1.8 1.8 -8 0 Q-1.8 -1.8 0 -8 Z" />
        </g>
        <g transform="translate(354 156)">
          <path className="wh-a-twinkle wh-d3 wh-c-fill-spark" d="M0 -7 Q1.5 -1.5 7 0 Q1.5 1.5 0 7 Q-1.5 1.5 -7 0 Q-1.5 -1.5 0 -7 Z" />
        </g>
        <g transform="translate(66 128)">
          <path className="wh-a-twinkle wh-d5 wh-c-fill-spark" d="M0 -6 Q1.3 -1.3 6 0 Q1.3 1.3 0 6 Q-1.3 1.3 -6 0 Q-1.3 -1.3 0 -6 Z" />
        </g>
        <g transform="translate(262 104)">
          <path className="wh-a-twinkle wh-d4 wh-c-fill-spark" d="M0 -5 Q1.1 -1.1 5 0 Q1.1 1.1 0 5 Q-1.1 1.1 -5 0 Q-1.1 -1.1 0 -5 Z" />
        </g>
        <circle cx="160" cy="108" r="82" fill="url(#wh6glow)" />
        <g className="wh-a-float">
          <path d="M153.3 58.5 A50 50 0 1 0 205.7 128.3 A44 44 0 0 1 153.3 58.5 Z" fill="url(#wh6moon)" />
          <circle cx="134" cy="118" r="5" fill="#C98243" opacity="0.35" />
          <circle cx="148" cy="140" r="3.5" fill="#C98243" opacity="0.35" />
          <circle cx="126" cy="94" r="3" fill="#C98243" opacity="0.35" />
        </g>
        <g opacity="0.9">
          <path className="wh-c-fill-hill2" d="M40 204 V186 a22 22 0 0 1 44 0 V204 Z" />
          <rect className="wh-c-fill-hill2" x="92" y="164" width="8" height="40" rx="2" />
          <path className="wh-c-fill-hill2" d="M92 164 l4 -10 l4 10 z" />
          <path className="wh-c-stroke-hill2" d="M62 160 v-8" strokeWidth="2" />
          <circle className="wh-c-fill-hill2" cx="62" cy="150" r="2.5" />
        </g>
        <rect className="wh-c-fill-shelf" x="40" y="206" width="320" height="12" rx="6" />
        <g transform="translate(306 24)">
          <g className="wh-a-swing">
            <path d="M0 0 V28" stroke="#94A3B8" strokeWidth="3" />
            <circle cx="0" cy="30" r="5" fill="none" stroke="#94A3B8" strokeWidth="3" />
            <path d="M-16 44 C-16 34 16 34 16 44 Z" fill="#64748B" />
            <rect x="-22" y="44" width="44" height="58" rx="10" fill="url(#wh6lan)" />
            <path d="M-12 96 V64 a12 12 0 0 1 24 0 V96 Z" fill="#FFFFFF" opacity="0.85" />
            <g className="wh-a-pulse">
              <path d="M-6 92 V70 a6 6 0 0 1 12 0 V92 Z" fill="#C98243" opacity="0.6" />
            </g>
            <path d="M-22 58 H22 M-22 88 H22" stroke="#475569" strokeWidth="2" opacity="0.5" />
            <path d="M-22 102 H22 L12 114 H-12 Z" fill="#64748B" />
            <path d="M0 114 v10" stroke="#C98243" strokeWidth="3" />
            <circle cx="0" cy="126" r="4" fill="#C98243" />
          </g>
        </g>
        <g className="wh-a-float wh-d3">
          <path d="M196 162 Q232 230 268 162" stroke="#8870BD" strokeWidth="1.5" fill="none" />
          <circle cx="196.0" cy="162.0" r="5.2" fill="url(#wh6bead)" />
          <circle cx="194.4" cy="160.2" r="1.5" fill="#FFFFFF" opacity="0.6" />
          <circle cx="201.5" cy="170.1" r="5.2" fill="url(#wh6bead)" />
          <circle cx="199.9" cy="168.3" r="1.5" fill="#FFFFFF" opacity="0.6" />
          <circle cx="207.1" cy="177.8" r="5.2" fill="url(#wh6bead)" />
          <circle cx="205.5" cy="176.0" r="1.5" fill="#FFFFFF" opacity="0.6" />
          <circle cx="212.6" cy="184.5" r="5.2" fill="url(#wh6bead)" />
          <circle cx="211.0" cy="182.7" r="1.5" fill="#FFFFFF" opacity="0.6" />
          <circle cx="218.2" cy="190.0" r="5.2" fill="url(#wh6bead)" />
          <circle cx="216.6" cy="188.2" r="1.5" fill="#FFFFFF" opacity="0.6" />
          <circle cx="223.7" cy="193.8" r="5.2" fill="url(#wh6bead)" />
          <circle cx="222.1" cy="192.0" r="1.5" fill="#FFFFFF" opacity="0.6" />
          <circle cx="229.2" cy="195.8" r="5.2" fill="url(#wh6bead)" />
          <circle cx="227.6" cy="194.0" r="1.5" fill="#FFFFFF" opacity="0.6" />
          <circle cx="234.8" cy="195.8" r="5.2" fill="url(#wh6bead)" />
          <circle cx="233.2" cy="194.0" r="1.5" fill="#FFFFFF" opacity="0.6" />
          <circle cx="240.3" cy="193.8" r="5.2" fill="url(#wh6bead)" />
          <circle cx="238.7" cy="192.0" r="1.5" fill="#FFFFFF" opacity="0.6" />
          <circle cx="245.8" cy="190.0" r="5.2" fill="url(#wh6bead)" />
          <circle cx="244.2" cy="188.2" r="1.5" fill="#FFFFFF" opacity="0.6" />
          <circle cx="251.4" cy="184.5" r="5.2" fill="url(#wh6bead)" />
          <circle cx="249.8" cy="182.7" r="1.5" fill="#FFFFFF" opacity="0.6" />
          <circle cx="256.9" cy="177.8" r="5.2" fill="url(#wh6bead)" />
          <circle cx="255.3" cy="176.0" r="1.5" fill="#FFFFFF" opacity="0.6" />
          <circle cx="262.5" cy="170.1" r="5.2" fill="url(#wh6bead)" />
          <circle cx="260.9" cy="168.3" r="1.5" fill="#FFFFFF" opacity="0.6" />
          <circle cx="268.0" cy="162.0" r="5.2" fill="url(#wh6bead)" />
          <circle cx="266.4" cy="160.2" r="1.5" fill="#FFFFFF" opacity="0.6" />
          <circle cx="232" cy="200" r="7" fill="#986DB4" />
          <path d="M232 206 v10" stroke="#8870BD" strokeWidth="3" />
          <path d="M232 214 l-7 12 h14 z" fill="#8870BD" />
        </g>
      </g>
    </>
  ),
  smile: (
    <>
      <defs>
        <clipPath id="wh7stage">
          <rect x="20" y="24" width="360" height="200" rx="40" />
        </clipPath>
      </defs>
      <g clipPath="url(#wh7stage)">
        <defs>
          <linearGradient id="wh7bell" x1="0" y1="0" x2="1" y2="0">
            <stop offset="0" stopColor="#C98243" stopOpacity="1" />
            <stop offset="1" stopColor="#FBF2E9" stopOpacity="1" />
          </linearGradient>
          <linearGradient id="wh7face" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#FBF2E9" stopOpacity="1" />
            <stop offset="1" stopColor="#C98243" stopOpacity="1" />
          </linearGradient>
          <linearGradient id="wh7desk" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#64748B" stopOpacity="1" />
            <stop offset="1" stopColor="#475569" stopOpacity="1" />
          </linearGradient>
          <linearGradient id="wh7clip" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#64748B" stopOpacity="1" />
            <stop offset="1" stopColor="#475569" stopOpacity="1" />
          </linearGradient>
        </defs>
        <rect className="wh-c-fill-stage wh-c-stroke-stageLine" x="20" y="24" width="360" height="200" rx="40" strokeWidth="2" />
        <circle className="wh-c-fill-backdrop" cx="240" cy="110" r="92" opacity="0.55" />
        <g transform="translate(84 62)">
          <path className="wh-a-twinkle wh-c-fill-spark" d="M0 -9 Q2.0 -2.0 9 0 Q2.0 2.0 0 9 Q-2.0 2.0 -9 0 Q-2.0 -2.0 0 -9 Z" />
        </g>
        <g transform="translate(352 48)">
          <path className="wh-a-twinkle wh-d2 wh-c-fill-spark" d="M0 -8 Q1.8 -1.8 8 0 Q1.8 1.8 0 8 Q-1.8 1.8 -8 0 Q-1.8 -1.8 0 -8 Z" />
        </g>
        <g className="wh-a-float wh-d1">
          <rect x="118" y="52" width="108" height="136" rx="14" fill="url(#wh7clip)" />
          <rect x="127" y="66" width="90" height="114" rx="8" fill="#FFFFFF" />
          <rect x="150" y="42" width="44" height="20" rx="7" fill="#334155" />
          <circle cx="172" cy="48" r="3" fill="#94A3B8" />
          <rect x="138" y="84" width="18" height="18" rx="5" fill="#EDF6F0" stroke="#398A68" strokeWidth="2.5" />
          <path className="wh-a-draw" d="M142 93 l4 4 l7 -8" stroke="#398A68" strokeWidth="3.5" fill="none" strokeLinecap="round" strokeLinejoin="round" />
          <rect x="164" y="89" width="42" height="7" rx="3.5" fill="#E2E8F0" />
          <rect x="138" y="114" width="18" height="18" rx="5" fill="#EDF6F0" stroke="#398A68" strokeWidth="2.5" />
          <path className="wh-a-draw wh-d2" d="M142 123 l4 4 l7 -8" stroke="#398A68" strokeWidth="3.5" fill="none" strokeLinecap="round" strokeLinejoin="round" />
          <rect x="164" y="119" width="42" height="7" rx="3.5" fill="#E2E8F0" />
          <rect x="138" y="144" width="18" height="18" rx="5" fill="#EDF6F0" stroke="#398A68" strokeWidth="2.5" />
          <path className="wh-a-draw wh-d4" d="M142 153 l4 4 l7 -8" stroke="#398A68" strokeWidth="3.5" fill="none" strokeLinecap="round" strokeLinejoin="round" />
          <rect x="164" y="149" width="42" height="7" rx="3.5" fill="#E2E8F0" />
        </g>
        <g className="wh-a-float wh-d4">
          <circle cx="76" cy="134" r="14" fill="#259B91" />
          <path d="M52 176 q24 -34 48 0 z" fill="#259B91" />
          <circle cx="102" cy="116" r="12" fill="#4776C7" />
          <path d="M102 110 v12 M96 116 h12" stroke="#FFFFFF" strokeWidth="3" strokeLinecap="round" />
        </g>
        <g transform="translate(298 84)">
          <g className="wh-a-bounce">
            <circle r="38" fill="url(#wh7face)" />
            <ellipse cx="-14" cy="-16" rx="8" ry="5" fill="#FFFFFF" opacity="0.35" />
            <path d="M-21.0 -4.0 q5.0 -6.0 10.0 0" stroke="#0F172A" strokeWidth="3.2" fill="none" strokeLinecap="round" />
            <path d="M11.0 -4.0 q5.0 -6.0 10.0 0" stroke="#0F172A" strokeWidth="3.2" fill="none" strokeLinecap="round" />
            <path d="M-8.0 6.0 q8.0 9.0 16.0 0" stroke="#0F172A" strokeWidth="3.2" fill="none" strokeLinecap="round" />
            <ellipse cx="-25.0" cy="5.0" rx="6.0" ry="4.0" fill="#C98243" opacity="0.38" />
            <ellipse cx="25.0" cy="5.0" rx="6.0" ry="4.0" fill="#C98243" opacity="0.38" />
          </g>
        </g>
        <rect x="40" y="186" width="320" height="22" rx="8" fill="url(#wh7desk)" />
        <rect x="40" y="186" width="320" height="5" rx="2.5" fill="#FFFFFF" opacity="0.18" />
        <g className="wh-a-float wh-d2">
          <rect x="250" y="176" width="64" height="10" rx="5" fill="#94A3B8" />
          <path d="M256 176 a26 26 0 0 1 52 0 z" fill="url(#wh7bell)" />
          <rect x="278" y="142" width="8" height="10" rx="3" fill="#64748B" />
          <path d="M264 170 a18 18 0 0 1 10 -18" stroke="#FFFFFF" strokeWidth="4" fill="none" strokeLinecap="round" opacity="0.6" />
        </g>
        <path className="wh-a-wave" d="M318 146 l10 -6" stroke="#C98243" strokeWidth="3" fill="none" strokeLinecap="round" />
        <path className="wh-a-wave wh-d1" d="M322 158 l12 0" stroke="#C98243" strokeWidth="3" fill="none" strokeLinecap="round" />
        <path className="wh-a-wave wh-d2" d="M246 146 l-10 -6" stroke="#C98243" strokeWidth="3" fill="none" strokeLinecap="round" />
      </g>
    </>
  ),
  quran: (
    <>
      <defs>
        <clipPath id="wh8stage">
          <rect x="20" y="24" width="360" height="200" rx="40" />
        </clipPath>
      </defs>
      <g clipPath="url(#wh8stage)">
        <defs>
          <radialGradient id="wh8sky">
            <stop offset="0" stopColor="#C98243" stopOpacity="0.45" />
            <stop offset="1" stopColor="#C98243" stopOpacity="0" />
          </radialGradient>
          <linearGradient id="wh8sun" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#FBF2E9" stopOpacity="1" />
            <stop offset="1" stopColor="#C98243" stopOpacity="1" />
          </linearGradient>
          <linearGradient id="wh8wood" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#C98243" stopOpacity="1" />
            <stop offset="1" stopColor="#C98243" stopOpacity="0.85" />
          </linearGradient>
          <linearGradient id="wh8page" x1="0" y1="0" x2="1" y2="0">
            <stop offset="0" stopColor="#FFFFFF" stopOpacity="1" />
            <stop offset="1" stopColor="#F1F5F9" stopOpacity="1" />
          </linearGradient>
        </defs>
        <rect className="wh-c-fill-stage wh-c-stroke-stageLine" x="20" y="24" width="360" height="200" rx="40" strokeWidth="2" />
        <circle cx="104" cy="170" r="120" fill="url(#wh8sky)" />
        <g transform="translate(104 168)">
          <g className="wh-a-rise">
            <g className="wh-a-spin-slow">
              <path d="M-50.0 -0.0 L-64.0 -0.0" stroke="#C98243" strokeWidth="5" strokeLinecap="round" />
              <path d="M-43.3 -25.0 L-55.4 -32.0" stroke="#C98243" strokeWidth="5" strokeLinecap="round" />
              <path d="M-25.0 -43.3 L-32.0 -55.4" stroke="#C98243" strokeWidth="5" strokeLinecap="round" />
              <path d="M0.0 -50.0 L0.0 -64.0" stroke="#C98243" strokeWidth="5" strokeLinecap="round" />
              <path d="M25.0 -43.3 L32.0 -55.4" stroke="#C98243" strokeWidth="5" strokeLinecap="round" />
              <path d="M43.3 -25.0 L55.4 -32.0" stroke="#C98243" strokeWidth="5" strokeLinecap="round" />
              <path d="M50.0 0.0 L64.0 0.0" stroke="#C98243" strokeWidth="5" strokeLinecap="round" />
            </g>
            <circle r="40" fill="url(#wh8sun)" />
          </g>
        </g>
        <g transform="translate(250 50) scale(1)">
          <path className="wh-a-fly" d="M-8 0 q4 -6 8 0 q4 -6 8 0" stroke="#94A3B8" strokeWidth="2.5" fill="none" strokeLinecap="round" />
        </g>
        <g transform="translate(276 62) scale(0.8)">
          <path className="wh-a-fly wh-d2" d="M-8 0 q4 -6 8 0 q4 -6 8 0" stroke="#94A3B8" strokeWidth="2.5" fill="none" strokeLinecap="round" />
        </g>
        <g transform="translate(226 66) scale(0.7)">
          <path className="wh-a-fly wh-d4" d="M-8 0 q4 -6 8 0 q4 -6 8 0" stroke="#94A3B8" strokeWidth="2.5" fill="none" strokeLinecap="round" />
        </g>
        <path className="wh-c-fill-hill2" d="M20 170 Q100 136 190 166 T380 160 V200 a24 24 0 0 1 -24 24 H44 a24 24 0 0 1 -24 -24 Z" />
        <path className="wh-c-fill-hill" d="M20 186 Q120 164 220 184 T380 180 V200 a24 24 0 0 1 -24 24 H44 a24 24 0 0 1 -24 -24 Z" />
        <path d="M150 212 L242 150 L252 160 L162 222 Z" fill="url(#wh8wood)" />
        <path d="M252 212 L160 150 L150 160 L240 222 Z" fill="url(#wh8wood)" />
        <path d="M150 212 L242 150" stroke="#FFFFFF" strokeWidth="2" opacity="0.25" />
        <g className="wh-a-float">
          <path d="M201 158 q-36 -12 -70 0 l-4 -66 q36 -14 74 2 q38 -16 74 -2 l-4 66 q-34 -12 -70 0 z" fill="#398A68" />
          <path d="M201 152 q-34 -14 -66 0 v-62 q34 -14 66 0 z" fill="url(#wh8page)" />
          <path d="M201 152 q34 -14 66 0 v-62 q-34 -14 -66 0 z" fill="url(#wh8page)" />
          <path d="M201 90 v62" stroke="#CBD5E1" strokeWidth="2" />
          <path d="M150 104 q24 -7 46 0" stroke="#CBD5E1" strokeWidth="2.4" fill="none" strokeLinecap="round" />
          <path d="M150 114 q24 -7 46 0" stroke="#CBD5E1" strokeWidth="2.4" fill="none" strokeLinecap="round" />
          <path d="M150 124 q24 -7 46 0" stroke="#CBD5E1" strokeWidth="2.4" fill="none" strokeLinecap="round" />
          <path d="M150 134 q24 -7 46 0" stroke="#CBD5E1" strokeWidth="2.4" fill="none" strokeLinecap="round" />
          <path d="M206 104 q22 -7 46 0" stroke="#CBD5E1" strokeWidth="2.4" fill="none" strokeLinecap="round" />
          <path d="M206 114 q22 -7 46 0" stroke="#CBD5E1" strokeWidth="2.4" fill="none" strokeLinecap="round" />
          <path d="M206 124 q22 -7 46 0" stroke="#CBD5E1" strokeWidth="2.4" fill="none" strokeLinecap="round" />
          <path d="M206 134 q22 -7 46 0" stroke="#CBD5E1" strokeWidth="2.4" fill="none" strokeLinecap="round" />
          <path d="M224 148 v22 l-5 -5 l-5 5 v-22" fill="#C98243" />
        </g>
        <g className="wh-a-float wh-d2">
          <rect x="292" y="164" width="68" height="44" rx="12" fill="#64748B" />
          <rect x="292" y="164" width="68" height="8" rx="4" fill="#FFFFFF" opacity="0.15" />
          <circle cx="306" cy="180" r="2" fill="#CBD5E1" />
          <circle cx="306" cy="187" r="2" fill="#CBD5E1" />
          <circle cx="306" cy="194" r="2" fill="#CBD5E1" />
          <circle cx="313" cy="180" r="2" fill="#CBD5E1" />
          <circle cx="313" cy="187" r="2" fill="#CBD5E1" />
          <circle cx="313" cy="194" r="2" fill="#CBD5E1" />
          <circle cx="320" cy="180" r="2" fill="#CBD5E1" />
          <circle cx="320" cy="187" r="2" fill="#CBD5E1" />
          <circle cx="320" cy="194" r="2" fill="#CBD5E1" />
          <circle cx="340" cy="186" r="9" fill="#C98243" />
          <circle cx="340" cy="186" r="3.5" fill="#475569" />
          <path d="M352 164 L366 140" stroke="#94A3B8" strokeWidth="3" strokeLinecap="round" />
          <circle cx="366" cy="140" r="3" fill="#94A3B8" />
        </g>
        <g transform="translate(290 170)">
          <path className="wh-a-wave" d="M-10 -10 a14.2 14.2 0 0 0 0 20" stroke="#259B91" strokeWidth="4" fill="none" strokeLinecap="round" />
        </g>
        <g transform="translate(290 170)">
          <path className="wh-a-wave wh-d1" d="M-18 -18 a25.6 25.6 0 0 0 0 36" stroke="#259B91" strokeWidth="4" fill="none" strokeLinecap="round" />
        </g>
        <g transform="translate(290 170)">
          <path className="wh-a-wave wh-d2" d="M-26 -26 a36.9 36.9 0 0 0 0 52" stroke="#259B91" strokeWidth="4" fill="none" strokeLinecap="round" />
        </g>
        <g transform="translate(340 60)">
          <path className="wh-a-twinkle wh-d2 wh-c-fill-spark" d="M0 -9 Q2.0 -2.0 9 0 Q2.0 2.0 0 9 Q-2.0 2.0 -9 0 Q-2.0 -2.0 0 -9 Z" />
        </g>
        <g transform="translate(170 48)">
          <path className="wh-a-twinkle wh-c-fill-spark" d="M0 -7 Q1.5 -1.5 7 0 Q1.5 1.5 0 7 Q-1.5 1.5 -7 0 Q-1.5 -1.5 0 -7 Z" />
        </g>
      </g>
    </>
  ),
};

function WelcomeScene({ id }: { id: WelcomeSceneId }) {
  return (
    <svg aria-hidden="true" className="block size-full" focusable="false" preserveAspectRatio="xMidYMid meet" viewBox="0 0 400 240">
      {SCENES[id]}
    </svg>
  );
}

export default memo(WelcomeScene);
