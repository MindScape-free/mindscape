export const mapGenerationStages = {
  opening: ['Opening Canvas', 'Getting your workspace ready.'],
  preparing: ['Preparing your request', 'Checking the map settings and input.'],
  cache: ['Checking for a matching map', 'Looking for a result that can be reused.'],
  search: ['Looking up sources', 'Finding relevant web sources for this topic.'],
  link: ['Reading your link', 'Looking for usable content at the source.'],
  transcript: ['Checking the video transcript', 'Looking for a transcript or useful video details.'],
  document: ['Finding key ideas in your document', 'Extracting concepts from the document text.'],
  drafting: ['Generating your mind map', 'Waiting for the AI to return the map structure.'],
  formatting: ['Preparing the map for Canvas', 'Organizing the returned branches and cards.'],
  saving: ['Saving the updated map', 'Writing the changes to your Library.'],
} as const;

export type MapGenerationStage = keyof typeof mapGenerationStages;

export function isMapGenerationStage(value: unknown): value is MapGenerationStage {
  return typeof value === 'string' && Object.hasOwn(mapGenerationStages, value);
}
