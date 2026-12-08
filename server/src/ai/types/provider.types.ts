/** Provider-independent input types retained by the existing AI services. */
export interface Part {
 text?:string;
 inlineData?:{mimeType?:string;data?:string};
 fileData?:{mimeType?:string;fileUri?:string};
 videoMetadata?:{fps?:number;startOffset?:string;endOffset?:string};
}
export interface Content {role?:string;parts?:Part[]}
export interface GenerateContentParameters {
 model:string;contents:string|Content[];
 config?:{systemInstruction?:string;responseMimeType?:string;responseJsonSchema?:unknown;maxOutputTokens?:number;abortSignal?:AbortSignal;usageStage?:string};
}
export interface ProviderResponse {text?:string;usageMetadata?:{promptTokenCount?:number;candidatesTokenCount?:number;totalTokenCount?:number}}
