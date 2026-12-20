import React, { useMemo, useState } from 'react';
import { BookOpen, Film, Play, PlayCircle, X } from 'lucide-react';
import { extractYouTubeEmbedUrl } from '../../lib/domain';
import type { TutorialVideo } from '../../types/wealthtools';
import { BrandLogo } from '../BrandLogo';

interface TutorialsModuleProps {
  tutorials: TutorialVideo[];
  siteName?: string;
}

export const TutorialsModule: React.FC<TutorialsModuleProps> = ({
  tutorials,
  siteName = 'Wealthtools',
}) => {
  const [selectedCategory, setSelectedCategory] = useState<string>('All');
  const [activeGuide, setActiveGuide] = useState<TutorialVideo | null>(null);
  const [playingVideoId, setPlayingVideoId] = useState<string | null>(null);

  const categories = useMemo(() => {
    const set = new Set<string>(['All']);
    for (const item of tutorials) {
      if (item.category) set.add(item.category);
    }
    return Array.from(set);
  }, [tutorials]);

  const filtered = useMemo(() => {
    if (selectedCategory === 'All') return tutorials;
    return tutorials.filter((t) => t.category === selectedCategory);
  }, [tutorials, selectedCategory]);

  return (
    <div className="space-y-8">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-[#E5E5E5] pb-5">
        <div>
          <p className="text-xs font-semibold text-[#5B46F6]">Video Guides &amp; Walkthroughs</p>
          <h1 className="font-display text-2xl font-bold text-[#0A0A0A] mt-0.5">
            Tutorials
          </h1>
          <p className="text-sm text-[#525252] mt-1">
            Watch our guides to learn how to use the platform effectively
          </p>
        </div>
        <div className="inline-flex items-center gap-2 px-3.5 py-2 bg-[#EEF2FF] text-[#5B46F6] rounded-xl text-xs font-semibold shrink-0">
          <PlayCircle className="w-4 h-4" />
          <span>{tutorials.length} Video Guide{tutorials.length === 1 ? '' : 's'}</span>
        </div>
      </div>

      {/* Category Filter */}
      {categories.length > 1 && (
        <div className="flex flex-wrap items-center gap-2">
          {categories.map((cat) => {
            const active = selectedCategory === cat;
            return (
              <button
                key={cat}
                type="button"
                onClick={() => setSelectedCategory(cat)}
                className={`px-3.5 py-1.5 rounded-xl text-xs font-semibold transition-colors cursor-pointer ${
                  active
                    ? 'bg-[#5B46F6] text-white shadow-[0_4px_12px_rgba(91,70,246,0.22)]'
                    : 'bg-white border border-[#E5E7EB] text-[#525252] hover:border-[#5B46F6] hover:text-[#5B46F6]'
                }`}
              >
                {cat}
              </button>
            );
          })}
        </div>
      )}

      {/* Vertical Shorts-Style Tutorial Grid */}
      {filtered.length === 0 ? (
        <div className="border border-[#EBEBEB] bg-white rounded-2xl p-10 text-center space-y-2">
          <Film className="w-8 h-8 text-[#9CA3AF] mx-auto" />
          <p className="text-sm font-semibold text-[#0A0A0A]">No tutorials uploaded yet</p>
          <p className="text-xs text-[#6B7280]">
            Admins can upload tutorial videos from Admin Portal → Tutorials.
          </p>
        </div>
      ) : (
        <div
          data-testid="tutorials-grid"
          className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6"
        >
          {filtered.map((tut) => {
            const ytEmbed = tut.videoUrl ? extractYouTubeEmbedUrl(tut.videoUrl) : null;
            const hasDirectVideo = Boolean(tut.videoUrl && !ytEmbed);
            const isPlaying = playingVideoId === tut.id;

            return (
              <article
                key={tut.id}
                className="group rounded-2xl overflow-hidden bg-[#0F172A] border border-[#1E293B] shadow-[0_12px_32px_rgba(15,23,42,0.12)] flex flex-col"
              >
                {/* Vertical 9:14 Shorts Stage */}
                <div className="relative aspect-[9/14] w-full bg-[#090D16] overflow-hidden">
                  {/* Top-left Shorts Badge */}
                  <div className="absolute top-3 left-3 z-20 inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-black/60 backdrop-blur-xs text-white text-xs font-bold pointer-events-none">
                    <span className="w-4 h-4 rounded bg-[#EF4444] flex items-center justify-center">
                      <Play className="w-2.5 h-2.5 fill-white text-white" />
                    </span>
                    <span>Shorts</span>
                  </div>

                  {/* Top-right Duration / Category */}
                  <div className="absolute top-3 right-3 z-20 px-2 py-1 rounded-lg bg-black/55 backdrop-blur-xs text-[10px] font-mono font-semibold text-white/90 pointer-events-none">
                    {tut.durationLabel || tut.category}
                  </div>

                  {hasDirectVideo ? (
                    <video
                      src={tut.videoUrl}
                      controls
                      playsInline
                      preload="metadata"
                      aria-label={tut.title}
                      className="w-full h-full object-cover bg-black"
                    />
                  ) : ytEmbed && isPlaying ? (
                    <iframe
                      src={`${ytEmbed}&autoplay=1`}
                      title={tut.title}
                      allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                      allowFullScreen
                      className="w-full h-full border-0"
                    />
                  ) : (
                    <button
                      type="button"
                      onClick={() => {
                        if (ytEmbed) {
                          setPlayingVideoId(tut.id);
                        } else {
                          setActiveGuide(tut);
                        }
                      }}
                      aria-label={`Play tutorial: ${tut.title}`}
                      className="w-full h-full flex flex-col justify-between p-4 pt-12 pb-24 text-left bg-gradient-to-b from-[#0F172A] via-[#111827] to-[#090D16] relative cursor-pointer"
                    >
                      {/* Stylized App Preview Card inside Vertical Frame */}
                      <div className="w-full rounded-2xl bg-gradient-to-br from-[#2563EB] to-[#1D4ED8] p-4 text-white shadow-lg space-y-3 border border-white/10">
                        <div className="flex items-center justify-between text-[11px] text-white/80">
                          <span>{siteName} Guide</span>
                          <BookOpen className="w-3.5 h-3.5" />
                        </div>
                        <div>
                          <p className="text-[10px] uppercase tracking-wider text-white/75">
                            {tut.category}
                          </p>
                          <p className="font-mono text-lg font-bold mt-0.5">
                            {tut.durationLabel || 'Step-by-Step'}
                          </p>
                        </div>
                        <div className="grid grid-cols-2 gap-2 pt-1">
                          <span className="px-2.5 py-1.5 rounded-lg bg-white text-[#1D4ED8] text-[10px] font-bold text-center">
                            Watch Guide
                          </span>
                          <span className="px-2.5 py-1.5 rounded-lg bg-white/15 text-white text-[10px] font-semibold text-center">
                            Quick Steps
                          </span>
                        </div>
                      </div>

                      <div className="w-full rounded-xl bg-white/5 border border-white/10 p-3 space-y-1.5">
                        <p className="text-[11px] font-semibold text-white/90">Quick Preview</p>
                        <p className="text-[11px] text-white/65 line-clamp-3 leading-relaxed">
                          {tut.description ||
                            'Tap to watch step-by-step walkthrough and usage tips.'}
                        </p>
                      </div>

                      {/* Center Play Button Matching Reference */}
                      <span className="absolute inset-0 flex items-center justify-center pointer-events-none">
                        <span className="w-16 h-11 rounded-2xl bg-[#EF4444] group-hover:scale-105 transition-transform shadow-[0_8px_24px_rgba(239,68,68,0.45)] flex items-center justify-center">
                          <Play className="w-6 h-6 fill-white text-white ml-0.5" />
                        </span>
                      </span>
                    </button>
                  )}

                  {/* Bottom Overlay Brand + Title */}
                  {!hasDirectVideo && !isPlaying && (
                    <div className="absolute inset-x-0 bottom-0 p-4 bg-gradient-to-t from-black/95 via-black/75 to-transparent pointer-events-none space-y-2">
                      <div className="flex items-center gap-2">
                        <BrandLogo size={22} withWordmark={false} />
                        <span className="text-xs font-semibold text-white">{siteName}</span>
                      </div>
                      <h2 className="font-display text-xs font-extrabold uppercase tracking-wide text-white leading-snug line-clamp-2">
                        {tut.title}
                      </h2>
                    </div>
                  )}
                </div>

                {/* Below Video Info Bar for uploaded/playing videos */}
                {(hasDirectVideo || isPlaying) && (
                  <div className="p-4 bg-[#111827] border-t border-white/10 space-y-1.5">
                    <div className="flex items-center gap-2">
                      <BrandLogo size={20} withWordmark={false} />
                      <span className="text-[11px] font-semibold text-white/80">{siteName}</span>
                      <span className="ml-auto text-[10px] font-mono text-white/50">
                        {tut.category}
                      </span>
                    </div>
                    <h2 className="font-display text-xs font-extrabold uppercase tracking-wide text-white leading-snug">
                      {tut.title}
                    </h2>
                    {tut.description && (
                      <p className="text-[11px] text-white/65 leading-relaxed">
                        {tut.description}
                      </p>
                    )}
                  </div>
                )}
              </article>
            );
          })}
        </div>
      )}

      {/* Walkthrough Modal for starter guides without external video uploaded yet */}
      {activeGuide && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="tutorial-guide-title"
          className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4"
        >
          <div className="w-full max-w-md bg-white border border-[#EBEBEB] rounded-2xl shadow-2xl p-6 space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <BrandLogo size={28} withWordmark={false} />
                <div>
                  <span className="text-[11px] font-semibold text-[#5B46F6]">
                    {activeGuide.category}
                  </span>
                  <h3
                    id="tutorial-guide-title"
                    className="font-display text-sm font-bold text-[#0A0A0A]"
                  >
                    {activeGuide.title}
                  </h3>
                </div>
              </div>
              <button
                type="button"
                aria-label="Close tutorial guide"
                onClick={() => setActiveGuide(null)}
                className="p-1.5 text-[#6B7280] hover:text-[#0A0A0A] rounded-lg cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-4 rounded-xl bg-[#F8FAFC] border border-[#E2E8F0] space-y-2 text-xs text-[#334155] leading-relaxed">
              <div className="flex items-center gap-1.5 font-semibold text-[#0F172A]">
                <BookOpen className="w-3.5 h-3.5 text-[#5B46F6]" />
                <span>Platform Walkthrough</span>
              </div>
              <p>
                {activeGuide.description ||
                  'Follow the on-screen module form and ensure your wallet is funded before submitting.'}
              </p>
            </div>

            <button
              type="button"
              onClick={() => setActiveGuide(null)}
              className="w-full h-10 bg-[#5B46F6] hover:bg-[#4A35E2] text-white text-xs font-semibold rounded-xl cursor-pointer"
            >
              Got it
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
