import { Github, Linkedin, Twitter } from 'lucide-react';

const SHARE_URL = 'https://www.fuse.rent';
const SHARE_TEXT =
  'Fuse: agents get tools. Fuse gives the human the kill switch, and the proof. Built on Concordium Testnet.';

const SOCIALS = [
  {
    label: 'GitHub',
    href: 'https://github.com/danielamodu/fuse',
    icon: Github,
    hint: 'Read the code',
  },
  {
    label: 'X / Twitter',
    href: `https://twitter.com/intent/tweet?text=${encodeURIComponent(SHARE_TEXT)}&url=${encodeURIComponent(SHARE_URL)}`,
    icon: Twitter,
    hint: 'Share the proof',
  },
  {
    label: 'LinkedIn',
    href: `https://www.linkedin.com/sharing/share-offsite/?url=${encodeURIComponent(SHARE_URL)}`,
    icon: Linkedin,
    hint: 'Share the brief',
  },
];

export function SocialButtons() {
  return (
    <div className="mt-12 flex flex-wrap items-center justify-center gap-3">
      {SOCIALS.map((social) => (
        <a
          key={social.label}
          href={social.href}
          target="_blank"
          rel="noopener noreferrer"
          className="pressable group inline-flex h-12 items-center gap-3 rounded-full border border-[#1F1E1C] bg-white px-6 shadow-[4px_4px_0_#1F1E1C] transition-transform hover:-translate-y-0.5 hover:shadow-[6px_6px_0_#1F1E1C]"
        >
          <social.icon className="h-5 w-5 text-[#3A4FD1]" aria-hidden="true" />
          <span className="text-left">
            <span className="block font-display text-sm font-semibold tracking-[-0.02em] text-[#1F1E1C]">
              {social.label}
            </span>
            <span className="block text-[11px] uppercase tracking-widest text-[#6B6F76]">
              {social.hint}
            </span>
          </span>
        </a>
      ))}
    </div>
  );
}
