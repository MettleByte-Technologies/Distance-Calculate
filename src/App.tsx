import { useState, useEffect } from "react";
import Papa from "papaparse";

interface CSVRow {
  [key: string]: string | undefined;
  distanceMiles?: string;
  duration?: string;
}

export default function App() {
  const [file, setFile] = useState<File | null>(null);
  const [apiLoaded, setApiLoaded] = useState(false);
  const [progress, setProgress] = useState<number>(0);

  const GOOGLE_API_KEY = "GOOGLE_API_KEY"; // Replace with your key
  const BATCH_SIZE = 25;
  const CONCURRENT_BATCHES = 4;

  
  useEffect(() => {
    const script = document.createElement("script");
    script.src = `https://maps.googleapis.com/maps/api/js?key=${GOOGLE_API_KEY}`;
    script.async = true;
    script.defer = true;
    script.onload = () => setApiLoaded(true);
    document.head.appendChild(script);
  }, []);

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (!e.target.files) return;
    setFile(e.target.files[0]);
  };

  const processCSV = () => {
    if (!file || !apiLoaded) return;

    Papa.parse(file, {
      header: true,
      skipEmptyLines: true,
      complete: async (results) => {
        const rows = results.data as CSVRow[];
        setProgress(0);

        const updatedRows = await processBatches(rows);
        exportCSV(updatedRows);
      },
    });
  }; 
    

  
  const processBatches = async (rows: CSVRow[]): Promise<CSVRow[]> => {
    const updatedRows: CSVRow[] = [...rows];
    let currentIndex = 0;

    while (currentIndex < rows.length) {
      const batchPromises = [];
      for (
        let i = 0;
        i < CONCURRENT_BATCHES && currentIndex + i * BATCH_SIZE < rows.length;
        i++
      ) {
        const start = currentIndex + i * BATCH_SIZE;
        const end = Math.min(start + BATCH_SIZE, rows.length);
        const batch = rows.slice(start, end);
        batchPromises.push(processBatch(batch, start, updatedRows));
      }

    
      await Promise.all(batchPromises);
      currentIndex += CONCURRENT_BATCHES * BATCH_SIZE;
      setProgress(Math.min(100, Math.round((currentIndex / rows.length) * 100)));
    }

    setProgress(100);
    return updatedRows;
  };


  const processBatch = async (
    batch: CSVRow[],
    startIndex: number,
    updatedRows: CSVRow[]
  ) => {
    const promises = batch.map((row, idx) => processRow(row, startIndex + idx, updatedRows));
    await Promise.all(promises);
  };

  
  const processRow = (row: CSVRow, index: number, updatedRows: CSVRow[]) => {
    return new Promise<void>((resolve) => {
      const originCoords = row["Origin"]?.split(",").map(Number);
      const destCoords = row["Destination"]?.split(",").map(Number);

      if (
        !originCoords ||
        originCoords.length !== 2 ||
        originCoords.some(isNaN) ||
        !destCoords ||
        destCoords.length !== 2 ||
        destCoords.some(isNaN)
      ) {
        updatedRows[index] = { ...row, distanceMiles: "Invalid coords", duration: "-" };
        resolve();
        return;
      }

      const service = new window.google.maps.DistanceMatrixService();
      service.getDistanceMatrix(
        {
          origins: [new window.google.maps.LatLng(originCoords[0], originCoords[1])],
          destinations: [new window.google.maps.LatLng(destCoords[0], destCoords[1])],
          travelMode: window.google.maps.TravelMode.DRIVING,
          unitSystem: window.google.maps.UnitSystem.METRIC,
        },
        (response, status) => {
          if (
            status === "OK" &&
            response &&
            response.rows[0].elements[0].status === "OK"
          ) {
            const element = response.rows[0].elements[0];
            const km = element.distance?.value! / 1000;
            const miles = km * 0.621371;
            updatedRows[index] = { ...row, distanceMiles: miles.toFixed(2), duration: element.duration?.text || "-" };
          } else {
            updatedRows[index] = { ...row, distanceMiles: "Error", duration: "-" };
          }
          resolve();
        }
      );
    });
  };


  const exportCSV = (rows: CSVRow[]) => {
    if (rows.length === 0) return;

    const csv = Papa.unparse(rows);
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.setAttribute("download", "distance_data.csv");
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  return (
    <div className="min-h-screen bg-gradient-to-r from-blue-100 to-purple-100 p-8">
      <h1 className="text-3xl font-bold text-center mb-6 text-gray-800">
        CSV Distance Calculator (Miles)
      </h1>

      <div className="flex justify-center mb-6 space-x-2">
        <input type="file" accept=".csv, .tsv, .txt" onChange={handleFileUpload} />
        <button
          onClick={processCSV}
          className="px-4 py-2 bg-blue-500 text-white rounded shadow hover:bg-blue-600 transition"
        >
          Process CSV & Export
        </button>
      </div>

      {progress > 0 && progress < 100 && (
        <div className="text-center mb-4">
          <p>Processing CSV... {progress}%</p>
          <div className="w-full bg-gray-200 h-4 rounded">
            <div className="bg-blue-500 h-4 rounded" style={{ width: `${progress}%` }}></div>
          </div>
        </div>
      )}

      {progress === 100 && (
        <p className="text-center text-green-600">Processing complete! CSV downloaded.</p>
      )}
    </div>
  );
}
