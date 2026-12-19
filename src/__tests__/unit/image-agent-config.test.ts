import {
  buildImageAgentUpsertSql,
  DEFAULT_IMAGE_AGENT_CONFIG,
  sanitizeImageAgentConfig,
  slugifyStyleValue,
} from '@/lib/image-agent-config';

describe('image-agent-config', () => {
  it('slugifies custom style labels cleanly', () => {
    expect(slugifyStyleValue('Isometric Blueprint!')).toBe('isometric-blueprint');
  });

  it('sanitizes custom styles, chips, and resets invalid defaultStyle to none', () => {
    const config = sanitizeImageAgentConfig({
      defaultStyle: 'deleted-style',
      styles: [
        { value: 'claymation', label: 'Claymation', promptHint: 'stop-motion clay texture' },
        { value: 'claymation', label: 'Duplicate' },
      ],
      quickChips: [{ label: '+ Clay', text: 'clay texture' }],
      moods: ['Playful', 'Playful', ''],
      aspectRatios: [
        { value: '1:1', label: 'Square', enabled: false },
        { value: '16:9', label: 'Wide', enabled: false },
        { value: '9:16', label: 'Tall', enabled: false },
      ],
    });

    expect(config.defaultStyle).toBe('none');
    expect(config.styles).toEqual([
      { value: 'none', label: 'Auto' },
      { value: 'claymation', label: 'Claymation', promptHint: 'stop-motion clay texture' },
    ]);
    expect(config.quickChips).toEqual([{ label: '+ Clay', text: 'clay texture' }]);
    expect(config.moods).toEqual(['Playful']);
    expect(config.aspectRatios.some(r => r.enabled)).toBe(true);
  });

  it('generates valid SQL upsert with escaped single quotes', () => {
    const sql = buildImageAgentUpsertSql({
      ...DEFAULT_IMAGE_AGENT_CONFIG,
      customInstruction: "Don't add logos",
    });

    expect(sql).toContain('INSERT INTO public.builtin_agent_settings');
    expect(sql).toContain("ON CONFLICT (agent_id) DO UPDATE SET");
    expect(sql).toContain("Don''t add logos");
  });
});
