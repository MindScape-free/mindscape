'use client';

import React from 'react';
import { Card, CardContent } from '@/components/ui/card';
import { Scale, Sparkles, User } from 'lucide-react';
import { cn } from '@/lib/utils';
import { ComparisonDimension } from '@/types/mind-map';

interface CompareCalculatorProps {
  dimensions: ComparisonDimension[];
  topicA: string;
  topicB: string;
  mapId: string;
}

interface Weights {
  [dimensionName: string]: number;
}

export const CompareCalculator = ({
  dimensions,
  topicA,
  topicB,
  mapId,
}: CompareCalculatorProps) => {
  const storageKey = `compare-weights-${mapId}`;

  const [weights, setWeights] = React.useState<Weights>(() => {
    if (typeof window === 'undefined') return {};
    try {
      const saved = localStorage.getItem(storageKey);
      if (saved) return JSON.parse(saved);
    } catch {}
    const initial: Weights = {};
    dimensions.forEach((d) => {
      initial[d.name] = 1;
    });
    return initial;
  });

  React.useEffect(() => {
    localStorage.setItem(storageKey, JSON.stringify(weights));
  }, [weights, storageKey]);

  const updateWeight = (name: string, value: number) => {
    setWeights((prev) => ({ ...prev, [name]: value }));
  };

  const computeScore = (getScore: (dim: ComparisonDimension) => number) => {
    let weightedSum = 0;
    let totalWeight = 0;
    dimensions.forEach((dim) => {
      const w = weights[dim.name] ?? 1;
      weightedSum += getScore(dim) * w;
      totalWeight += w;
    });
    return totalWeight > 0 ? weightedSum / totalWeight : 0;
  };

  const aiScoreA = computeScore((d) => (d as any).topicAScore ?? 5);
  const aiScoreB = computeScore((d) => (d as any).topicBScore ?? 5);

  const userScoreA = computeScore((d) => {
    const words = d.topicAInsight.split(' ').length;
    return Math.min(10, Math.max(1, Math.round(words / 3)));
  });
  const userScoreB = computeScore((d) => {
    const words = d.topicBInsight.split(' ').length;
    return Math.min(10, Math.max(1, Math.round(words / 3)));
  });

  const aiWinner = aiScoreA > aiScoreB ? topicA : aiScoreA < aiScoreB ? topicB : 'Tie';
  const userWinner = userScoreA > userScoreB ? topicA : userScoreA < userScoreB ? topicB : 'Tie';

  return (
    <Card className="relative overflow-hidden rounded-3xl bg-zinc-900/30 backdrop-blur-3xl border border-white/10 shadow-2xl ring-1 ring-white/5">
      <div className="absolute inset-0 bg-gradient-to-br from-primary/5 via-transparent to-blue-500/5 opacity-60 pointer-events-none" />

      <div className="relative z-10 px-8 py-6 border-b border-white/5 bg-white/[0.02]">
        <div className="flex items-center gap-4">
          <div className="w-11 h-11 flex items-center justify-center rounded-2xl bg-primary/20 border border-primary/30 text-primary shadow-[0_0_20px_rgba(139,92,246,0.2)]">
            <Scale className="w-5 h-5" />
          </div>
          <div>
            <p className="text-[9px] font-black text-primary/70 uppercase tracking-[0.35em] font-orbitron mb-0.5">Personal Weighting</p>
            <h2 className="text-lg font-black text-white tracking-tight uppercase font-orbitron leading-none">Winner Calculator</h2>
          </div>
        </div>
      </div>

      <CardContent className="relative z-10 p-8 space-y-8">
        <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
          {dimensions.map((dim) => (
            <div key={dim.name} className="space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-sm font-bold text-zinc-200 uppercase tracking-tight">{dim.name}</span>
                <span className="text-xs font-mono text-primary font-bold">{(weights[dim.name] ?? 1).toFixed(1)}x</span>
              </div>
              <input
                type="range"
                value={weights[dim.name] ?? 1}
                onChange={(e) => updateWeight(dim.name, parseFloat(e.target.value))}
                min={0}
                max={3}
                step={0.1}
                className="w-full h-2 bg-zinc-800 rounded-lg appearance-none cursor-pointer accent-primary"
              />
              <div className="flex justify-between text-[10px] text-zinc-600 font-medium">
                <span>Ignore</span>
                <span>Normal</span>
                <span>Priority</span>
              </div>
            </div>
          ))}
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-6 pt-6 border-t border-white/5">
          {/* AI Verdict */}
          <div className="space-y-4">
            <div className="flex items-center gap-2.5">
              <div className="w-7 h-7 rounded-lg bg-primary/15 border border-primary/25 flex items-center justify-center">
                <Sparkles className="w-3.5 h-3.5 text-primary" />
              </div>
              <span className="text-[9px] font-black text-zinc-500 uppercase tracking-[0.2em]">AI Verdict (Static)</span>
            </div>
            <div className="flex items-center gap-4">
              <div className="flex-1 text-center p-4 rounded-xl bg-white/[0.03] border border-white/5">
                <p className="text-[10px] font-black text-zinc-500 uppercase tracking-widest mb-1">{topicA}</p>
                <p className={cn("text-2xl font-black font-orbitron", aiScoreA > aiScoreB ? "text-emerald-400" : "text-zinc-400")}>
                  {aiScoreA.toFixed(1)}
                </p>
              </div>
              <div className="text-xs font-bold text-zinc-600">VS</div>
              <div className="flex-1 text-center p-4 rounded-xl bg-white/[0.03] border border-white/5">
                <p className="text-[10px] font-black text-zinc-500 uppercase tracking-widest mb-1">{topicB}</p>
                <p className={cn("text-2xl font-black font-orbitron", aiScoreB > aiScoreA ? "text-emerald-400" : "text-zinc-400")}>
                  {aiScoreB.toFixed(1)}
                </p>
              </div>
            </div>
            <div className="text-center">
              <span className="text-xs font-bold text-primary">{aiWinner === 'Tie' ? 'Tie' : `Winner: ${aiWinner}`}</span>
            </div>
          </div>

          {/* Your Verdict */}
          <div className="space-y-4">
            <div className="flex items-center gap-2.5">
              <div className="w-7 h-7 rounded-lg bg-blue-500/15 border border-blue-500/25 flex items-center justify-center">
                <User className="w-3.5 h-3.5 text-blue-400" />
              </div>
              <span className="text-[9px] font-black text-zinc-500 uppercase tracking-[0.2em]">Your Verdict (Dynamic)</span>
            </div>
            <div className="flex items-center gap-4">
              <div className="flex-1 text-center p-4 rounded-xl bg-white/[0.03] border border-white/5">
                <p className="text-[10px] font-black text-zinc-500 uppercase tracking-widest mb-1">{topicA}</p>
                <p className={cn("text-2xl font-black font-orbitron", userScoreA > userScoreB ? "text-emerald-400" : "text-zinc-400")}>
                  {userScoreA.toFixed(1)}
                </p>
              </div>
              <div className="text-xs font-bold text-zinc-600">VS</div>
              <div className="flex-1 text-center p-4 rounded-xl bg-white/[0.03] border border-white/5">
                <p className="text-[10px] font-black text-zinc-500 uppercase tracking-widest mb-1">{topicB}</p>
                <p className={cn("text-2xl font-black font-orbitron", userScoreB > userScoreA ? "text-emerald-400" : "text-zinc-400")}>
                  {userScoreB.toFixed(1)}
                </p>
              </div>
            </div>
            <div className="text-center">
              <span className="text-xs font-bold text-blue-400">{userWinner === 'Tie' ? 'Tie' : `Winner: ${userWinner}`}</span>
            </div>
          </div>
        </div>
      </CardContent>
    </Card>
  );
};
