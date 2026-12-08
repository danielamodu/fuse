import { Github, Linkedin, Twitter } from 'lucide-react';

const SHARE_URL = 'https://www.fuse.rent';
const SHARE_TEXT =
  'Fuse: agents get tools. Fuse gives the human the kill switch, and the proof. Built on Concordium Testnet.';

const SOCIALS = [
  {
    label: 'GitHub',
    href: 'https://github.com/danielamodu/fuse',
    icon: Github,
  },
  {
    label: 'X / Twitter',
    href: `https://twitter.com/intent/tweet?text=${encodeURIComponent(SHARE_TEXT)}&url=${encodeURIComponent(SHARE_URL)}`,
    icon: Twitter,
  },
  {
    label: 'LinkedIn',
    href: `https://www.linkedin.com/sharing/share-offsite/?url=${encodeURIComponent(SHARE_URL)}`,
    icon: Linkedin,
  },
];

export function SocialButtons() {
  return (
    <div className="mt-6 flex items-center gap-3">
      {SOCIALS.map((social) => (
        <a
          key={social.label}
          href={social.href}
          target="_blank"
          rel="noopener noreferrer"
          aria-label={social.label}
          className="pressable inline-flex h-11 w-11 items-center justify-center rounded-full border border-white/40 bg-white transition-transform hover:-translate-y-0.5"
        >
          <social.icon className="h-5 w-5 text-[#3A4FD1]" aria-hidden="true" />
        </a>
      ))}
    </div>
  );
}
