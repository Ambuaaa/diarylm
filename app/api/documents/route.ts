import { NextRequest, NextResponse } from "next/server" ;
import { collection, query, where, getDocs } from "firebase/firestore" ;
import { db } from "@/lib/firebase";


export async function GET(request: NextRequest) {
  try {
    const {searchParams} = new URL(request.url) ; // 1. parses the string from the URL
    const userId = searchParams.get("userId") ; // Example: /api/documents?userId=abc → extracts "abc"

    if(!userId){
      return NextResponse.json(
        {error: "Please input the User ID"} ,
        {status: 400},
      );
    }
    // 2.build firestore query : select all the docs in documents where userId field equals the given userId 
    const q = query(
      collection(db, "documents"), 
      where ("userId", "==", userId)
    );

    const querySnapshot = await getDocs(q) ; // 3. Get results || run query -> get a snapshot (like a list of results)

    const document = querySnapshot.docs.map( (doc) => ({ // 4. mapping them into plain JS objext 
      id: doc.id,
      ...doc.data() , // takes all the key-value pairs from the actual document data(e.g. name: "laptop", price: 1200) and "spreads them diretly into the new object" || Efficient way to copy all the document's fields 
    })) ; // eg. [{id: "3e0b2e8f7d9c",title: "My First Blog Post", author: "Alice",publishedDate: "2024-05-15T10:00:00Z"}]

    return NextResponse.json({ document }) ; // 5. return JSOn to frontend 

  } catch (error) {
    console.error("Error fetching documents:", error) ;
     return NextResponse.json(
        {error: "Failed to fetch the documents"} ,
        {status: 500},
      );
  }
}