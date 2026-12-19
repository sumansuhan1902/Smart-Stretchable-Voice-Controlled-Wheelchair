# Setup, Execution & Verification Guide

## Prerequisites

- Python 3.10+ (tested on Python 3.14)
- Modern Chromium/Edge/Firefox browser with WebGL enabled

## Installation

From the project root (`Smart_Wheelchair_3D`):

```powershell
python -m pip install -r requirements.txt
```

## Running the Simulation Server

```powershell
python -m backend.app
```

Then open your browser to:

`http://127.0.0.1:5000`

## Running Automated Backend Tests

```powershell
python -m unittest discover -s tests -v
```
