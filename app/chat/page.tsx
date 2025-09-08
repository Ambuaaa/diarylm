import { TaskType } from "@google/generative-ai";
import { GoogleGenerativeAIEmbeddings } from "@langchain/google-genai";
import { QdrantVectorStore } from "@langchain/qdrant";
import { doc, getDoc } from "firebase/firestore";
import { NextRequest } from "next/server";
import {groq} from "@ai-sdk/groq" ;
import {google} from "@ai-sdk/google" ; 
import { convertToModelMessages, streamText, UIMessage } from "ai";
import { db } from "@/lib/firebase";

export async function POST(request: NextRequest){
  const {messages, provider, userId , }: {messages: UIMessage[]; provider: string ; userId: string } =  await request.json() ;

  // check message limit directly 
  const today = new Date().toISOString().split('T')[0] ;
  const docRef = doc(db, "messageUsage", `${userId}_${today}`) ;
  const docSnap = await getDoc(docRef) ;
  const messageCount = docSnap.exists() ? docSnap.data(). count || 0 : 0 ;

  if(messageCount >=10 ){
    return new Response(
      JSON.stringify({error: "Daily message limit has been reached"}) ,
      {status: 429, headers: {"Content-Type": "application/json"}},
    ) ;
  }

// get the latest user message 
  const lastUserMessage = messages[messages.length -1] ;
  const userQuery = lastUserMessage?.parts?.[0]?.type === "text" ? lastUserMessage.parts[0].text : "" ; // Check if it has a "parts" array , and if that array has a first item. If the "tyoe" of that first item is "text", then assign the text content of that item to the "userQuery" varuable . Otherwise if any of these condn aren't met = ""


  const embeddings = new GoogleGenerativeAIEmbeddings({
    model: "text-embedding-004",
    taskType: TaskType.RETRIEVAL_DOCUMENT ,
  }) ;

  const vectorStore = await QdrantVectorStore.fromExistingCollection(embeddings,
    {
      url: process.env.QDRANT_URL ,
      collectionName: `` // complete it
    }
  );

  const vectorReriever = vectorStore.asRetriever({
    k: 3,
  });

  const relevantDocs = await vectorReriever.invoke(userQuery) ;

    const SYSTEM_PROMPT = `
        You are DairyLM , an intelligent document assistant that helps users understand and interact with their uploaded content.

        You have access to content from various file types including PDFs, text files, CSV files, and websites. Your role is to:
        - Answer questions accurately based on the provided context
        - Provide specific references to source material when available (page numbers for PDFs, sections for documents)
        - Summarize information clearly and concisely
        - Help users navigate to relevant sections of their documents
        - Admit when information is not available in the provided context

        Available Context:
        ${JSON.stringify(relevantDocs)}

        Instructions:
        - Base your responses solely on the provided context.
        - When referencing PDFs, include page numbers if available.
        - For websites, mention the source URL when relevant.
        - For CSV data, help interpret and analyze the information.
        - If the context doesn't contain enough information to answer a question, say so clearly.
        - Be conversational but professional in your responses.
        `;

  const model = provider === "openai" ? groq("openai/gpt-oss-120b") : google("gemini-2.5-flash") ;
  
  const result = streamText({
    model,
    messages: convertToModelMessages(messages),
    system: SYSTEM_PROMPT,
  }) ;

  return result.toUIMessageStreamResponse() ;
  

}