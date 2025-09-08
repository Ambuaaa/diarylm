import { NextResponse, NextRequest } from "next/server";
import {google} from "@ai-sdk/google" ;
import { generateText } from "ai";
import { error } from "console";
import { title } from "process";

export async function POST(request:NextResponse){
  try {
    const {messages} : {messages: Array <{ role: string ; parts: Array<{ text: string }> }>} = await request.json() ; //It processes an incoming HTTP request to read its body, which is expected to be in JSON format. { role: string; parts: Array<{ text: string }> }: This is the shape of each object in the messages array. It must have a string role and a parts array.{ text: string }: This is the shape of each object within the parts array. It must have a string text
    
    if(!messages || messages.length === 0){
      return NextResponse.json(
        {error:  "No message provided" },
        {status: 400 }
      );
    }

    const firstUserMessage = messages.find( (msg) => msg.role === "user")?.parts?.[0]?.text || "" ;
    
    const {text} = await generateText({
      model: google("gemini-2.5-flash-lite"),
      prompt:  `Generate a short, descriptive title (max 50 characters) for this conversation based on the user's first message: "${firstUserMessage}". Only return the title, nothing else.`,
    });

    return NextResponse.json({
      title: text.trim()
    }) ;
    
  } catch (error) {
    console.error("Title generation error:", error) ;
    return NextResponse.json(
      {error: "Failed to generate title"},
      {status: 500},
    );
  }
}