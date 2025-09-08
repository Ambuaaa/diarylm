import {NextRequest, NextResponse} from "next/server" ;
import { PDFLoader } from "@langchain/community/document_loaders/fs/pdf";
import { CheerioWebBaseLoader } from "@langchain/community/document_loaders/web/cheerio";
import {compile} from "html-to-text" ;
import { RecursiveUrlLoader } from "@langchain/community/document_loaders/web/recursive_url";

import { Document } from "@langchain/core/documents";
import path from "path";
import { writeFile, unlink } from "fs/promises";
import { CSVLoader } from "@langchain/community/document_loaders/fs/csv";
import { TextLoader } from "langchain/document_loaders/fs/text";
import { RecursiveCharacterTextSplitter } from "langchain/text_splitter";
import { GoogleGenerativeAIEmbeddings } from "@langchain/google-genai";
import { TaskType } from "@google/generative-ai";
import { QdrantVectorStore } from "@langchain/qdrant";




// Parse the incoming request

export async function POST(request: NextRequest){
  try {
    const formData = await request.formData() ;

    const file = formData.get("file") as File ;
    const type = formData.get("type") as string ;
    const textContent = formData.get("text") as string ;
    const userId = formData.get("userId") as string ;
    const filename = formData.get("filename") as string ;
    const url = formData.get("url") as string ; 

// The endpoint expects a multipart/form-data POST with one of: file, text, or url, plus type and userId.
    if(!type || (!file && !textContent && !url) || !userId ){
      return NextResponse.json(
        {
        error:"Type, userId and either file or text content , or URL are required ",
      },
      {status: 400 } , // validate inputs
     ) ;
    }

// load document from the correct sources 

    let docs: Document[] = [] ;

    if (url) {
      if(type == "single"){
        const loader = new CheerioWebBaseLoader(url) ; // for a single page 0 grab the content and convert to text 
        docs = await loader.load() ; 
      }else{
        const compiledConvert = compile({wordwrap: 130}) ;
        const loader = new RecursiveUrlLoader(url, { // for crawling multiple pages(uses html-to-text to strip HTML).
          extractor: compiledConvert ,
          maxDepth: 2 ,
          excludeDirs: ["/api", "/admin"] ,
        });
        docs = await loader.load() ;
      }
    } 
    // handle text
    else if(textContent) { // wrap the text 
      docs = [new Document({pageContent: textContent})] ; 
    }
    // handle files
    else if(file){ // convert file to a Buffer , write to a temp file(/temp/<filename>) , then choose loader based on type(PDFloader , CSVloaderm, TextLoader)
      const bytes = await file.arrayBuffer() ;
      const buffer = Buffer.from(bytes) ;
      const tempPath = path.join("/tmp", file.name) ;
      await writeFile(tempPath, buffer) ;
    
    let loader ;
      if(type === "pdf"){
      loader = new PDFLoader(tempPath) ;
    } else if( type == "csv"){
      loader = new CSVLoader(tempPath) ;
    } else{
      loader = new TextLoader(tempPath) ; 
    }
    
    docs = await loader.load() ;
    await unlink(tempPath) ; 
    }
// splitting documents into chunks - this turns the pageContent blobs into many overlapping chunks so retrieval can find relevant pieces.
  const textSplitter = new RecursiveCharacterTextSplitter({
    chunkSize: 1000,
    chunkOverlap: 400 ,
  }) ;
  
  const splitDocs = await textSplitter.splitDocuments(docs) ;
  
// Attach metadata(userId , filename) -  ensures every chunks carries userId (so later you can filter by owner) and filename 
  const docsWithMetadata = splitDocs.map( (doc) => ({
    ...doc, // pageContent: doc.pageContent
    metadata: {...doc.metadata, userId, filename} ,
  })) ;

// Create embeddings - uses Google GenAI embedding model to convert text chunks into vectors 
  const embeddings = new GoogleGenerativeAIEmbeddings({
    model: "text-embedding-004",
    taskType: TaskType.RETRIEVAL_DOCUMENT,
  }) ;

// Write to Qdrant- stores vectors + metadata in Qdrant 
  await QdrantVectorStore.fromDocuments(docsWithMetadata, embeddings, {
    url: process.env.QDRANT_URL ,
    collectionName: `` // fill it afterward 
  }) ;

// return success
  return NextResponse.json({
    success: true ,
    chunks: docsWithMetadata.length ,
  }) ;

  } catch (error) {
    console.error("Error processing file:", error) ;
    return NextResponse.json({
      error: error instanceof Error ? error.message : "An unexpected error has occured",
    },
      {status: 500} ,
    );    
  }
}
